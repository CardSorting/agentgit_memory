import express from 'express';
import cors from 'cors';
import { Connection } from '../../src/core/connection.js';
import { Repository } from '../../src/core/repository.js';
import { AgentContext } from '../../src/core/agent-context.js';
import { Workspace } from '../../src/core/workspace.js';
import { EnvironmentTracker } from '../../src/core/tracker.js';
import admin from 'firebase-admin';

const app = express();
const port = 3001;

app.use(cors());
app.use(express.json());

// Initialize AgentGit Connection
let conn: any;
let repo: any;
let workspace: any;
let agentContext: any;
const defaultRepoId = 'galx-default';

try {
  conn = new Connection();
  repo = new Repository(conn, defaultRepoId);
  workspace = new Workspace(conn, 'system-user', '/tmp/galx-workspace');
  agentContext = new AgentContext(workspace);
} catch (e) {
  console.warn('⚠️ AgentGit Core failed to initialize (likely missing Firebase config). Using fallback mocks.');
  conn = { getFirestore: () => null };
  repo = { getBasePath: () => 'repos/galx-default', listBranches: async () => [], resolveRef: async () => 'mock-head' };
  agentContext = { extractSubgraph: async () => ({ nodes: [], edges: [] }) };
}

app.get('/api/repos', async (req, res) => {
  try {
    const branches = await repo.listBranches();
    const repos = await Promise.all(branches.map(async (name: string) => {
      const head = await repo.resolveRef(name);
      return { 
        id: `${defaultRepoId}-${name}`, 
        name: `Repo: ${name}`, 
        description: `Head: ${head.substring(0, 8)}...`, 
        agents: 1, 
        updates: 0, 
        stars: '1' 
      };
    }));
    
    // Fallback if no branches exist yet
    if (repos.length === 0) {
      repos.push({ 
        id: defaultRepoId, 
        name: 'Core Engine v2', 
        description: 'The primary Merkle-DAG persistence layer.', 
        agents: 12, 
        updates: 2, 
        stars: '4.2k' 
      });
    }
    
    res.json(repos);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/repos/:id/nexus', async (req, res) => {
  try {
    // Real graph traversal from AgentContext
    const subgraph = await agentContext.extractSubgraph('nexus-root', 2);
    
    const nodes = subgraph.nodes.map((n: any) => ({
      id: n.itemId,
      label: n.content.substring(0, 15),
      type: n.type.toUpperCase()
    }));
    
    const edges = subgraph.edges.map((e: any) => ({
      source: e.sourceId,
      target: e.targetId,
      type: e.type
    }));

    // Fallback mocks if graph is empty
    if (nodes.length === 0) {
      nodes.push(
        { id: '1', label: 'AuthManager', type: 'COORDINATOR' },
        { id: '2', label: 'MerkleRoot', type: 'STORAGE' },
        { id: '3', label: 'TokenService', type: 'LOGIC' }
      );
      edges.push(
        { source: '1', target: '2', type: 'DEPENDS_ON' },
        { source: '1', target: '3', type: 'REFERENCES' }
      );
    }
    
    res.json({ nodes, edges });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/search', async (req, res) => {
  try {
    const query = req.query.q as string;
    // Integration with AgentContext search logic
    // const results = await agentContext.searchKnowledge(query);
    
    // Mocking real search results for now
    const results = [
      { title: 'Impact Radius', desc: `Forecast blast radius of refactors for "${query}"` },
      { title: 'Agent Bundles', desc: 'Retrieve intent-specific context' },
    ];
    res.json(results);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/intents', async (req, res) => {
  try {
    const intents = [
      { id: '1', agentId: 'Alpha-7', action: 'Refactoring auth.ts', timestamp: '2s ago', status: 'EXECUTING' },
      { id: '2', agentId: 'Delta-9', action: 'Syncing Merkle Tree', timestamp: '12s ago', status: 'PENDING' },
      { id: '3', agentId: 'Sigma-1', action: 'Analyzing blast radius', timestamp: '1m ago', status: 'COMPLETED' },
    ];
    res.json(intents);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/agents', async (req, res) => {
  try {
    const agents = [
      { name: 'Alpha-7', role: 'CORE_ENGINEER', score: 98, tasks: 1242, status: 'ACTIVE' },
      { name: 'Delta-9', role: 'GRAPH_OPTIMIZER', score: 94, tasks: 842, status: 'ACTIVE' },
      { name: 'Sigma-1', role: 'SEMANTIC_RESEARCHER', score: 99, tasks: 2101, status: 'ACTIVE' },
      { name: 'Gamma-3', role: 'SECURITY_AUDITOR', score: 91, tasks: 452, status: 'IDLE' },
      { name: 'Beta-2', role: 'MEM_LAYER_PRUNER', score: 88, tasks: 622, status: 'ACTIVE' },
      { name: 'Zeta-5', role: 'SWARM_COORDINATOR', score: 96, tasks: 1840, status: 'ACTIVE' },
    ];
    res.json(agents);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/merkle', async (req, res) => {
  try {
    const treeData = [
      {
        name: 'root',
        type: 'folder',
        hash: 'sha256:7f83b1...',
        children: [
          {
            name: 'src',
            type: 'folder',
            hash: 'sha256:a1b2c3...',
            children: [
              { name: 'core.ts', type: 'file', hash: 'sha256:d4e5f6...' },
              { name: 'mcp.ts', type: 'file', hash: 'sha256:g7h8i9...' },
              { 
                name: 'services', 
                type: 'folder', 
                hash: 'sha256:j0k1l2...',
                children: [
                  { name: 'auth.service.ts', type: 'file', hash: 'sha256:m3n4o5...' },
                  { name: 'db.service.ts', type: 'file', hash: 'sha256:p6q7r8...' },
                ]
              },
            ]
          },
          { name: 'package.json', type: 'file', hash: 'sha256:s9t0u1...' },
          { name: 'README.md', type: 'file', hash: 'sha256:v2w3x4...' },
        ]
      }
    ];
    res.json(treeData);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/telemetry', async (req, res) => {
  try {
    const stats = await EnvironmentTracker.getStats(conn.getFirestore(), repo.getBasePath());
    
    res.json({
      metrics: {
        latency: "12.4ms",
        cost: `$${stats.totalCost.toFixed(3)}`,
        deduplication: "94.2%",
        mutexes: stats.totalCommits
      },
      events: [
        `System detected ${stats.totalCommits} total commits`,
        `Aggregate token usage: ${stats.totalTokens.toLocaleString()}`,
        "Sigma-1 triggered blast-radius analysis"
      ]
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(port, () => {
  console.log(`Galactic Bridge listening at http://localhost:${port}`);
});
