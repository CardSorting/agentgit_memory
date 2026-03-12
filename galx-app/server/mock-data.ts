
export const MOCK_BRANCHES = [
  { name: 'main', head: '0x7f83b12a' },
  { name: 'feat/galactic-search', head: '0x1a2b3c4d' },
  { name: 'hotfix/mutex-deadlock', head: '0x9e8f7a6b' }
];

export const MOCK_NEXUS = {
  nodes: [
    { id: 'CORE_ENGINE', label: 'CORE_ENGINE', type: 'core', x: 50, y: 50 },
    { id: 'auth.ts', label: 'auth.ts', type: 'file', x: 30, y: 30 },
    { id: 'api.ts', label: 'api.ts', type: 'file', x: 70, y: 30 },
    { id: 'utils.ts', label: 'utils.ts', type: 'file', x: 20, y: 60 },
    { id: 'db.ts', label: 'db.ts', type: 'file', x: 80, y: 60 },
    { id: 'agent-context.ts', label: 'agent-context.ts', type: 'file', x: 50, y: 20 },
    { id: 'mcp.ts', label: 'mcp.ts', type: 'file', x: 40, y: 80 }
  ],
  edges: [
    { sourceId: 'CORE_ENGINE', targetId: 'auth.ts', type: 'depends_on' },
    { sourceId: 'CORE_ENGINE', targetId: 'api.ts', type: 'depends_on' },
    { sourceId: 'CORE_ENGINE', targetId: 'utils.ts', type: 'references' },
    { sourceId: 'CORE_ENGINE', targetId: 'db.ts', type: 'depends_on' },
    { sourceId: 'CORE_ENGINE', targetId: 'agent-context.ts', type: 'manages' },
    { sourceId: 'CORE_ENGINE', targetId: 'mcp.ts', type: 'exposes' }
  ]
};

export const MOCK_SEARCH_RESULTS = [
  { itemId: 'kb_1', type: 'vector', content: 'Auth transaction resolution using Merkle-DAG ensures O(log N) verification.', confidence: 0.98, hubScore: 12 },
  { itemId: 'kb_2', type: 'fact', content: 'AgentGit V2 uses Gemini 2.0 for all high-dimensional vector embeddings.', confidence: 0.95, hubScore: 8 },
  { itemId: 'kb_3', type: 'rule', content: 'All writes must claim a TaskMutex before modifying branch head pointers.', confidence: 0.99, hubScore: 15 }
];

export const MOCK_INTENTS = [
  { agent: 'Alpha-7', intent: 'Refactor auth-transaction-handler to use recursive Merkle resolution.', status: 'MERGED', time: '2m ago', repo: 'core-engine' },
  { agent: 'Delta-9', intent: 'Implement speculative blast-radius analysis for upcoming graph schema migration.', status: 'SPECULATIVE', time: '5m ago', repo: 'knowledge-graph' },
  { agent: 'Sigma-1', intent: 'Optimize Gemini vector quantization parameters.', status: 'PROPOSED', time: '12m ago', repo: 'gemini-gateway' }
];

export const MOCK_AGENTS = [
  { name: 'Alpha-7', role: 'CORE_ENGINEER', score: 98, tasks: 1242, status: 'ACTIVE' },
  { name: 'Delta-9', role: 'GRAPH_OPTIMIZER', score: 94, tasks: 842, status: 'ACTIVE' },
  { name: 'Sigma-1', role: 'SEMANTIC_RESEARCHER', score: 99, tasks: 2101, status: 'ACTIVE' }
];

export const MOCK_MERKLE = [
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
        ]
      },
      { name: 'package.json', type: 'file', hash: 'sha256:s9t0u1...' }
    ]
  }
];
