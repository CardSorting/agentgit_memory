import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import type { Repository } from './repository.js';
import type { AgentContext, TraversalFilter } from './agent-context.js';
import { EnvironmentTracker, telemetryQueue } from './tracker.js';

export class AgentGitMCP {
  private server: McpServer;
  private repo: Repository;
  private agentContext?: AgentContext | undefined;

  constructor(repo: Repository, agentContext?: AgentContext) {
    this.repo = repo;
    this.agentContext = agentContext;
    this.server = new McpServer({
      name: 'AgentGit',
      version: '1.0.0'
    });
    this.registerTools();
  }

  private registerTools() {
    this.server.tool(
      'agentgit_list_files',
      'List all files on a given AgentGit branch',
      {
        branch: z.string().describe('Branch name to list files from'),
        prefix: z.string().optional().describe('Optional path prefix to filter files')
      },
      async (args) => {
        try {
          const files = await this.repo.files().listFiles(args.branch, args.prefix);
          const formatted = files.map(f => `${f.path} (${(f.size / 1024).toFixed(1)}kb)`).join('\n');
          return { content: [{ type: 'text', text: formatted || 'No files found.' }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_read_file',
      'Read a file from an AgentGit branch',
      {
        branch: z.string().describe('Branch name'),
        path: z.string().describe('Path to the file')
      },
      async (args) => {
        try {
          const file = await this.repo.files().readFile(args.branch, args.path);
          return { content: [{ type: 'text', text: file.content }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_write_file',
      'Write a file directly to an AgentGit branch, creating a commit automatically.',
      {
        branch: z.string().describe('Branch name'),
        path: z.string().describe('Path to write'),
        content: z.string().describe('File content'),
        message: z.string().describe('Commit message'),
        decisionIds: z.string().optional().describe('Comma-separated Knowledge Base Decision IDs to link to this commit')
      },
      async (args) => {
        try {
          const decisionIds = args.decisionIds ? args.decisionIds.split(',').map(id => id.trim()) : undefined;
          const commitId = await this.repo.files().writeFile(args.branch, args.path, args.content, 'AgentGitMCP', { 
            message: args.message,
            decisionIds
          });
          return { content: [{ type: 'text', text: `Successfully wrote file and created commit ${commitId}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_delete_file',
      'Delete a file from an AgentGit branch',
      {
        branch: z.string().describe('Branch name'),
        path: z.string().describe('Path to the file to delete')
      },
      async (args) => {
        try {
          const commitId = await this.repo.files().deleteFile(args.branch, args.path, 'AgentGitMCP');
          return { content: [{ type: 'text', text: `Successfully deleted file and created commit ${commitId}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_checkout',
      'Gets current branch log',
      {
        branch: z.string().describe('Branch name')
      },
      async (args) => {
        try {
          const logs = await this.repo.log(args.branch, { limit: 1 });
          if (logs.length === 0) {
            return { content: [{ type: 'text', text: `Branch empty or not found.` }] };
          }
          const latest = logs[0]!;
          return { content: [{ type: 'text', text: `Currently at commit ${latest.id} by ${latest.author || 'System'}\nMessage: ${latest.message || 'No message'}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_diff',
      'Compare two refs (branch, tag, or commit ID)',
      {
        refA: z.string().describe('First ref to compare'),
        refB: z.string().describe('Second ref to compare')
      },
      async (args) => {
        try {
          const diff = await this.repo.diff(args.refA, args.refB);
          return { content: [{ type: 'text', text: JSON.stringify(diff, null, 2) }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_history',
      'List commit history for a branch with semantic filtering',
      {
        branch: z.string().describe('Branch name'),
        limit: z.number().optional().default(10).describe('Max number of commits to return'),
        author: z.string().optional().describe('Filter by author name'),
        messageRegex: z.string().optional().describe('Filter by commit message regex'),
      },
      async (args) => {
        try {
          const options: any = { limit: args.limit };
          if (args.author) options.author = args.author;
          if (args.messageRegex) options.messageRegex = args.messageRegex;

          const history = await this.repo.log(args.branch, options);
          const formatted = history.map(h => `[${h.id.substring(0, 7)}] ${h.author}: ${h.message} (${h.timestamp.toDate().toISOString()})`).join('\n');
          return { content: [{ type: 'text', text: formatted || 'No history found matching criteria.' }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_status',
      'Get repository and branch overview',
      {
        branch: z.string().describe('Branch name')
      },
      async (args) => {
        try {
          const status = await this.repo.status(args.branch);
          return { content: [{ type: 'text', text: JSON.stringify(status, null, 2) }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_rebase',
      'Rebase a branch onto another ref',
      {
        branch: z.string().describe('Branch to rebase'),
        onto: z.string().describe('Ref to rebase onto'),
        author: z.string().describe('Author name for replayed commits')
      },
      async (args) => {
        try {
          const newHead = await this.repo.rebase(args.branch, args.onto, args.author);
          return { content: [{ type: 'text', text: `Successfully rebased. New head: ${newHead}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}. You might need to resolve conflicts manually.` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_stash',
      'Stash current branch state without committing',
      {
        branch: z.string().describe('Branch to stash'),
        label: z.string().optional().describe('Optional label for the stash')
      },
      async (args) => {
        try {
          const stashId = await this.repo.stash(args.branch, args.label);
          return { content: [{ type: 'text', text: `Successfully stashed state. Stash ID: ${stashId}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_bisect',
      'Find a bad commit using binary search',
      {
        badRef: z.string().describe('Known bad ref'),
        goodRef: z.string().describe('Known good ref'),
        targetFile: z.string().describe('File path to check for changes')
      },
      async (args) => {
        try {
          const result = await this.repo.bisect(args.badRef, args.goodRef, async (node) => {
            const tree = node.tree || node.data?.tree || {};
            return !!tree[args.targetFile];
          });
          return { content: [{ type: 'text', text: `Bisect complete. First "bad" node found: ${result.id} (${result.message})` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_merge',
      'Merge one branch into another',
      {
        source: z.string().describe('Source branch name'),
        target: z.string().describe('Target branch name'),
        author: z.string().describe('Author name for the merge commit')
      },
      async (args) => {
        try {
          const resultId = await this.repo.merge(args.source, args.target, args.author);
          return { content: [{ type: 'text', text: resultId ? `Successfully merged. New commit: ${resultId}` : 'Already up to date.' }] };
        } catch (e: any) {
          // If the error contains a 'conflicts' payload, return it formatted for the agent
          if (e.code === 'MERGE_CONFLICT' && e.conflicts) {
            return { 
              content: [{ type: 'text', text: `MERGE CONFLICT:\n${e.conflicts.join('\n')}\nPlease resolve these files manually and then commit.` }], 
              isError: true 
            };
          }
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_cherry_pick',
      'Apply a specific commit to a target branch',
      {
        nodeId: z.string().describe('Commit ID to copy'),
        target: z.string().describe('Target branch name'),
        author: z.string().describe('Author name for the new commit')
      },
      async (args) => {
        try {
          const resultId = await this.repo.cherryPick(args.nodeId, args.target, args.author);
          return { content: [{ type: 'text', text: `Successfully cherry-picked into ${resultId}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_compress_history',
      'Compact the recent history of a branch into a single semantic summary node',
      {
        branch: z.string().describe('Branch name'),
        summaryData: z.string().describe('The compacted JSON data representing the aggregated state/decisions'),
        message: z.string().describe('Summary message describing what was compacted'),
        author: z.string().describe('Author name')
      },
      async (args) => {
        try {
          let parsedData = {};
          try { parsedData = JSON.parse(args.summaryData); } catch (e) { parsedData = { text: args.summaryData }; }
          const commitId = await this.repo.summarize(args.branch, parsedData, args.author, args.message);
          return { content: [{ type: 'text', text: `Successfully compacted history into summary node ${commitId}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_create_scratchpad',
      'Create an isolated scratchpad branch for safe experimentation',
      {
        baseRef: z.string().describe('Branch or node to fork from (e.g. main)'),
        scratchpadName: z.string().describe('Name for the new scratchpad branch')
      },
      async (args) => {
        try {
          await this.repo.createBranch(args.scratchpadName, args.baseRef);
          return { content: [{ type: 'text', text: `Created isolated scratchpad branch '${args.scratchpadName}' from '${args.baseRef}'` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_context_graph',
      'Analyze history to find files structurally correlated (frequently co-modified) with a target file.',
      {
        branch: z.string().describe('Branch name'),
        path: z.string().describe('Target file path')
      },
      async (args) => {
        try {
          const graph = await this.repo.getContextGraph(args.branch, args.path);
          const formatted = graph.map(g => `${g.path} (co-modified ${g.weight} times)`).join('\n');
          return { content: [{ type: 'text', text: formatted || 'No structural correlations found.' }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_time_travel',
      'Rollback a branch to its exact chronological state before a given ISO timestamp.',
      {
        branch: z.string().describe('Branch name'),
        timestamp: z.string().describe('ISO 8601 timestamp (e.g. "2023-10-25T14:30:00Z")'),
        author: z.string().describe('Author initiating the rollback')
      },
      async (args) => {
        try {
          const date = new Date(args.timestamp);
          if (isNaN(date.getTime())) throw new Error('Invalid ISO timestamp');
          const recoveryId = await this.repo.timeTravel(args.branch, date, args.author);
          return { content: [{ type: 'text', text: `Time travel successful. Branch rolled back to node: ${recoveryId}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_blame',
      'Identify the last agent/author and commit that modified a specific file.',
      {
        branch: z.string().describe('Branch name'),
        path: z.string().describe('File path')
      },
      async (args) => {
        try {
          const blameInfo = await this.repo.blame(args.branch, args.path);
          return { content: [{ type: 'text', text: `Last modified by: ${blameInfo.lastAuthor}\nCommit: ${blameInfo.lastNodeId}\nMessage: ${blameInfo.lastMessage}\nTime: ${blameInfo.lastTimestamp.toDate().toISOString()}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_revert',
      'Invert a specific commit/decision without dropping subsequent history.',
      {
        branch: z.string().describe('Branch name'),
        nodeId: z.string().describe('The ID of the commit to revert'),
        author: z.string().describe('Author executing the revert')
      },
      async (args) => {
        try {
          const commitId = await this.repo.revert(args.branch, args.nodeId, args.author);
          return { content: [{ type: 'text', text: `Successfully reverted ${args.nodeId}. Revert commit: ${commitId}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_claim_file',
      'Claim a file for exclusive editing to prevent swarm merge conflicts.',
      {
        branch: z.string().describe('Branch name'),
        path: z.string().describe('File path to claim'),
        author: z.string().describe('Agent ID claiming the file')
      },
      async (args) => {
        try {
          await this.repo.files().claimFile(args.branch, args.path, args.author);
          return { content: [{ type: 'text', text: `Successfully claimed ${args.path} on ${args.branch} for ${args.author}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_release_file',
      'Release an exclusive file claim.',
      {
        branch: z.string().describe('Branch name'),
        path: z.string().describe('File path to release'),
        author: z.string().describe('Agent ID releasing the file')
      },
      async (args) => {
        try {
          await this.repo.files().releaseFile(args.branch, args.path, args.author);
          return { content: [{ type: 'text', text: `Successfully released claim on ${args.path} for ${args.author}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_generate_changelog',
      'Generate a structural RAG-ready changelog summarizing the cumulative differences between two refs.',
      {
        baseRef: z.string().describe('The starting reference or branch (e.g., main)'),
        headRef: z.string().describe('The ending reference or branch (e.g., feature-branch)')
      },
      async (args) => {
        try {
          const changelog = await this.repo.generateChangelog(args.baseRef, args.headRef);
          return { content: [{ type: 'text', text: changelog }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_recover_dropped_file',
      'Agentic Self-Healing: Scan history to find the last known state of a deleted file and resurrect it.',
      {
        branch: z.string().describe('Branch where the file was lost'),
        path: z.string().describe('Path to the lost file'),
        author: z.string().describe('Agent triggering the recovery')
      },
      async (args) => {
        try {
          const commitId = await this.repo.recoverFile(args.branch, args.path, args.author);
          return { content: [{ type: 'text', text: `Successfully recovered ${args.path} in new commit ${commitId}` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_detect_chokepoints',
      'Hyper-Cognition: Identify bottleneck files that have ultra-high churn and are frequently modified by multiple agents contemporaneously.',
      {
        branch: z.string().describe('Branch name'),
        limit: z.number().optional().default(10).describe('Max number of files to return')
      },
      async (args) => {
        try {
          const chokepoints = await this.repo.detectChokepoints(args.branch, args.limit);
          const formatted = chokepoints.map(c => `${c.path} (Score: ${c.score} | Churn: ${c.churn} | Authors: ${c.authors})`).join('\n');
          return { content: [{ type: 'text', text: formatted || 'No significant choke points found.' }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_blast_radius',
      'Hyper-Cognition: Recursively analyze history to determine what secondary and tertiary files are semantically coupled with the given file.',
      {
        branch: z.string().describe('Branch name'),
        path: z.string().describe('Target file path'),
        maxDepth: z.number().optional().default(2).describe('Depth of recursive analysis (e.g. 2)')
      },
      async (args) => {
        try {
          const blastRadius = await this.repo.calculateBlastRadius(args.branch, args.path, args.maxDepth);
          const formatted = blastRadius.map(b => `${b.path} (Depth: ${b.depth})`).join('\n');
          return { content: [{ type: 'text', text: formatted || 'No measurable blast radius dependencies found.' }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    this.server.tool(
      'agentgit_create_ghost_branch',
      'Create an ephemeral testing branch that automatically self-destructs after 1 hour (Zero DB bloat).',
      {
        baseRef: z.string().describe('Branch or node to fork from'),
        ghostName: z.string().describe('Name for the new ghost branch')
      },
      async (args) => {
        try {
          await this.repo.createBranch(args.ghostName, args.baseRef, { isEphemeral: true });
          return { content: [{ type: 'text', text: `Created ghost branch '${args.ghostName}'. It will self-destruct in 60 minutes.` }] };
        } catch (e: any) {
          return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
        }
      }
    );

    if (this.agentContext) {
      this.server.tool(
        'agentgit_add_knowledge',
        'Add a new node to the Knowledge Graph',
        {
          kbId: z.string().describe('Unique ID or "auto" to generate'),
          type: z.enum(['fact', 'vector', 'rule']).describe('Type of knowledge item'),
          content: z.string().describe('The knowledge payload or fact'),
          tags: z.string().optional().describe('Comma-separated list of tags (e.g., "architecture,auth")'),
          edgesJson: z.string().optional().describe('JSON string of array of GraphEdge objects: [{ targetId, type, weight }]')
        },
        async (args) => {
          try {
            const tagsArray = args.tags ? args.tags.split(',').map(t => t.trim()).filter(Boolean) : [];
            let edgesArray = [];
            if (args.edgesJson) {
              edgesArray = JSON.parse(args.edgesJson);
            }
            const newId = await this.agentContext!.addKnowledge(args.kbId, args.type, args.content, {
              tags: tagsArray,
              edges: edgesArray
            });
            return { content: [{ type: 'text', text: `Successfully added knowledge graph node: ${newId}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_query_graph',
        'Search the knowledge graph using semantic similarity (cosine) or substring matching with tag filtering',
        {
          query: z.string().describe('Substring query to search within content'),
          tags: z.string().optional().describe('Comma-separated tags to filter by'),
          limit: z.number().optional().default(10).describe('Max results'),
          queryEmbeddingJson: z.string().optional().describe('Optional JSON array of numbers representing the query embedding vector for cosine similarity ranking'),
          augmentWithGraph: z.boolean().optional().default(false).describe('If true, perform 1-hop traversal from top results to include neighboring context')
        },
        async (args) => {
          try {
            const tagsArray = args.tags ? args.tags.split(',').map(t => t.trim()).filter(Boolean) : undefined;
            let queryEmbedding: number[] | undefined;
            if (args.queryEmbeddingJson) {
              queryEmbedding = JSON.parse(args.queryEmbeddingJson);
            }
            const results = await this.agentContext!.searchKnowledge(args.query, tagsArray, args.limit, queryEmbedding, { augmentWithGraph: args.augmentWithGraph });
            const formatted = results.map((r: any) => `[${r.itemId}] (${r.type}) conf:${r.confidence ?? 1.0} tags: [${r.tags?.join(', ')}]\n${r.content}`).join('\n\n');
            return { content: [{ type: 'text', text: formatted || 'No knowledge graph nodes found matching criteria.' }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_traverse_graph',
        'Traverse graph edges to find interconnected knowledge nodes with directional and type/weight filtering',
        {
          kbId: z.string().describe('The starting Knowledge Base item ID'),
          maxDepth: z.number().optional().default(2).describe('Maximum number of hops (edges) to traverse'),
          direction: z.enum(['outbound', 'inbound', 'both']).optional().default('outbound').describe('Edge direction to follow'),
          edgeTypes: z.string().optional().describe('Comma-separated edge types to follow (supports,contradicts,blocks,depends_on,references)'),
          minWeight: z.number().optional().describe('Minimum edge weight threshold (0.0–1.0)')
        },
        async (args) => {
          try {
            const filter: TraversalFilter = { direction: args.direction as any };
            if (args.edgeTypes) {
              filter.edgeTypes = args.edgeTypes.split(',').map(t => t.trim()) as any[];
            }
            if (args.minWeight !== undefined) {
              filter.minWeight = args.minWeight;
            }
            const results = await this.agentContext!.traverseGraph(args.kbId, args.maxDepth, filter);
            const formatted = results.map((r: any) => `[${r.itemId}] (${r.type}) conf:${r.confidence ?? 1.0} tags: [${r.tags?.join(', ')}]\nOutbound: ${JSON.stringify(r.edges)}\nInbound: ${JSON.stringify(r.inboundEdges || [])}\n${r.content}`).join('\n\n');
            return { content: [{ type: 'text', text: formatted || 'No connected edge nodes found.' }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_get_agent_bundle',
        'Fetch a holistic intelligence bundle containing an agent profile, its active tasks, and recent unexpired graph nodes.',
        {
          agentId: z.string().describe('Agent Identity ID')
        },
        async (args) => {
          try {
            const bundle = await this.agentContext!.getAgentBundle(args.agentId);
            return { content: [{ type: 'text', text: JSON.stringify(bundle, null, 2) }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_append_memory_layer',
        'Append a long-term directive or context string to the agent\'s persistent Memory Layer. This context survives across tasks.',
        {
          agentId: z.string().describe('Agent Identity ID'),
          memory: z.string().describe('The context or directive string to remember')
        },
        async (args) => {
          try {
            await this.agentContext!.appendMemoryLayer(args.agentId, args.memory);
            return { content: [{ type: 'text', text: `Successfully appended memory to ${args.agentId}'s memory layer.` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_append_shared_memory',
        'Contribute a global rule, fact or guideline to the swarm-wide shared memory layer (The "Shared Rulebook").',
        {
          memory: z.string().describe('The context or directive string to share with the entire swarm')
        },
        async (args) => {
          try {
            await this.agentContext!.appendSharedMemory(args.memory);
            return { content: [{ type: 'text', text: `Successfully appended memory to the swarm-wide shared rulebook.` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_spawn_task',
        'Initialize a new task for an agent. Complexity (1.0-10.0) scales the economic budget and context depth.',
        {
          taskId: z.string().describe('Unique Task ID'),
          agentId: z.string().describe('Assignee Agent ID'),
          description: z.string().describe('Detailed task objective'),
          complexity: z.number().optional().default(1.0).describe('Complexity score (1.0 = Standard, 5.0 = Refactor, 10.0 = Migration)'),
          linkedKnowledgeIds: z.string().optional().describe('Comma-separated Knowledge IDs relevant to this task')
        },
        async (args) => {
          try {
            const kbIds = args.linkedKnowledgeIds ? args.linkedKnowledgeIds.split(',').map(id => id.trim()) : [];
            await this.agentContext!.spawnTask(args.taskId, args.agentId, args.description, args.complexity, kbIds);
            return { content: [{ type: 'text', text: `Task '${args.taskId}' spawned successfully with complexity ${args.complexity}.` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_get_task_context',
        'Generate a perfect contextual window for an agent working on a specific task, resolving the multi-hop graph of required knowledge automatically.',
        {
          taskId: z.string().describe('The ID of the task to resolve context for')
        },
        async (args) => {
          try {
            const context = await this.agentContext!.getTaskContext(args.taskId);
            return { content: [{ type: 'text', text: JSON.stringify(context, null, 2) }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      // ─── KNOWLEDGE LIFECYCLE TOOLS ───

      this.server.tool(
        'agentgit_update_knowledge',
        'Partially update a knowledge graph node (content, tags, edges, confidence). Automatically reconciles bidirectional edge index.',
        {
          kbId: z.string().describe('The Knowledge Base item ID to update'),
          content: z.string().optional().describe('New content (replaces existing)'),
          tags: z.string().optional().describe('Comma-separated new tags (replaces existing)'),
          edgesJson: z.string().optional().describe('JSON array of new GraphEdge objects (replaces existing edges)'),
          confidence: z.number().optional().describe('New confidence score (0.0–1.0)')
        },
        async (args) => {
          try {
            const patch: any = {};
            if (args.content !== undefined) patch.content = args.content;
            if (args.tags !== undefined) patch.tags = args.tags.split(',').map(t => t.trim()).filter(Boolean);
            if (args.edgesJson !== undefined) patch.edges = JSON.parse(args.edgesJson);
            if (args.confidence !== undefined) patch.confidence = args.confidence;
            await this.agentContext!.updateKnowledge(args.kbId, patch);
            return { content: [{ type: 'text', text: `Successfully updated knowledge node: ${args.kbId}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_delete_knowledge',
        'Delete a knowledge graph node and clean up all bidirectional edge references on connected nodes.',
        {
          kbId: z.string().describe('The Knowledge Base item ID to delete')
        },
        async (args) => {
          try {
            await this.agentContext!.deleteKnowledge(args.kbId);
            return { content: [{ type: 'text', text: `Successfully deleted knowledge node: ${args.kbId}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_merge_knowledge',
        'Fold one knowledge node into another: unions tags, concatenates content, re-points edges, averages confidence, deletes source.',
        {
          sourceId: z.string().describe('The knowledge node to fold (will be deleted)'),
          targetId: z.string().describe('The knowledge node to merge into (will be preserved and enriched)')
        },
        async (args) => {
          try {
            await this.agentContext!.mergeKnowledge(args.sourceId, args.targetId);
            return { content: [{ type: 'text', text: `Successfully merged ${args.sourceId} into ${args.targetId}. Source deleted.` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      // ─── GRAPH ANALYTICS TOOLS ───

      this.server.tool(
        'agentgit_node_centrality',
        'Get degree centrality metrics for a knowledge node (inbound + outbound edge count). Higher = more connected hub.',
        {
          kbId: z.string().describe('The Knowledge Base item ID')
        },
        async (args) => {
          try {
            const result = await this.agentContext!.getNodeCentrality(args.kbId);
            return { content: [{ type: 'text', text: `Node: ${result.kbId}\nInbound Edges: ${result.inbound}\nOutbound Edges: ${result.outbound}\nTotal Degree Centrality: ${result.totalDegree}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_extract_subgraph',
        'Extract a self-contained serializable subgraph from a root node — perfect for injecting into an LLM context window.',
        {
          rootId: z.string().describe('The root Knowledge Base item ID'),
          maxDepth: z.number().optional().default(2).describe('Maximum traversal depth'),
          direction: z.enum(['outbound', 'inbound', 'both']).optional().default('both').describe('Edge direction'),
          edgeTypes: z.string().optional().describe('Comma-separated edge types to follow')
        },
        async (args) => {
          try {
            const filter: TraversalFilter = { direction: args.direction as any };
            if (args.edgeTypes) {
              filter.edgeTypes = args.edgeTypes.split(',').map(t => t.trim()) as any[];
            }
            const subgraph = await this.agentContext!.extractSubgraph(args.rootId, args.maxDepth, filter);
            return { content: [{ type: 'text', text: JSON.stringify(subgraph, null, 2) }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      // ─── CONFIDENCE DECAY TOOL ───

      this.server.tool(
        'agentgit_decay_confidence',
        'Batch decay confidence on knowledge nodes older than a threshold. Multiplies existing confidence by the given factor.',
        {
          factor: z.number().describe('Decay multiplier (0.0–1.0). E.g., 0.9 reduces confidence by 10%.'),
          olderThanIso: z.string().describe('ISO 8601 timestamp. Only nodes created before this date are affected.')
        },
        async (args) => {
          try {
            const olderThan = new Date(args.olderThanIso);
            if (isNaN(olderThan.getTime())) throw new Error('Invalid ISO timestamp');
            const result = await this.agentContext!.decayConfidence(args.factor, olderThan);
            return { content: [{ type: 'text', text: `Confidence decay applied. ${result.decayedCount} nodes affected.` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      // ─── EMBEDDING TOOLS ───

      this.server.tool(
        'agentgit_embed_knowledge',
        'Force (re-)embed a specific knowledge node using Gemini Embedding 2. Updates the node\'s embedding vector in-place.',
        {
          kbId: z.string().describe('The Knowledge Base item ID to embed')
        },
        async (args) => {
          try {
            const node = await this.agentContext!.getKnowledge(args.kbId);
            await this.agentContext!.updateKnowledge(args.kbId, { content: node.content });
            const updated = await this.agentContext!.getKnowledge(args.kbId);
            const dims = updated.embedding ? updated.embedding.length : 0;
            return { content: [{ type: 'text', text: `Successfully embedded node ${args.kbId}. Vector dimensions: ${dims}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_semantic_search',
        'Search the knowledge graph by natural language. Auto-embeds the query using Gemini Embedding 2 and ranks results by cosine similarity.',
        {
          query: z.string().describe('Natural language search query'),
          tags: z.string().optional().describe('Comma-separated tags to filter by'),
          limit: z.number().optional().default(10).describe('Max results'),
          augmentWithGraph: z.boolean().optional().default(false).describe('If true, perform 1-hop traversal from top results to include neighboring context')
        },
        async (args) => {
          try {
            const tagsArray = args.tags ? args.tags.split(',').map(t => t.trim()).filter(Boolean) : undefined;
            const results = await this.agentContext!.searchKnowledge(args.query, tagsArray, args.limit, undefined, { augmentWithGraph: args.augmentWithGraph });
            const formatted = results.map((r: any) => {
              const embDims = r.embedding ? r.embedding.length : 0;
              return `[${r.itemId}] (${r.type}) conf:${r.confidence ?? 1.0} embed:${embDims}d tags:[${r.tags?.join(', ')}]\n${r.content}`;
            }).join('\n\n');
            return { content: [{ type: 'text', text: formatted || 'No results found.' }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_reembed_all',
        'Batch re-embed all knowledge nodes using Gemini Embedding 2. Useful when migrating to a new embedding model.',
        {},
        async () => {
          try {
            const result = await this.agentContext!.reembedAll();
            return { content: [{ type: 'text', text: `Batch re-embedding complete. Embedded: ${result.embeddedCount}, Skipped: ${result.skippedCount}` }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_get_telemetry',
        'Audit your own intelligence usage: Get real-time cost, token, and commit telemetry for the current agent or task.',
        {
          agentId: z.string().optional().describe('Filter by specific Agent ID'),
          taskId: z.string().optional().describe('Filter by specific Task ID')
        },
        async (args) => {
          try {
            const stats = await EnvironmentTracker.getStats(this.repo.getDb(), this.repo.getBasePath(), args.agentId, args.taskId);
            let budget = (EnvironmentTracker as any).DEFAULT_TASK_BUDGET; 
            if (args.taskId) {
              budget = await EnvironmentTracker.getTaskBudget(this.repo.getDb(), this.repo.getBasePath(), args.taskId);
            }
            const report = EnvironmentTracker.getReport(stats, budget);
            return { content: [{ type: 'text', text: report }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_context_cache_stats',
        'Audit the ultra-low latency (<200ms) graph in-memory cache. View hits, misses, and current size.',
        {},
        async () => {
          try {
            const stats = this.agentContext!.getCacheStats();
            return { content: [{ type: 'text', text: JSON.stringify(stats, null, 2) }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_get_top_hubs',
        'Intelligent Onboarding: Identify the most important "Hub" nodes in the global knowledge graph for rapid cognitive indexing.',
        {
          limit: z.number().optional().default(10).describe('Max number of hubs to return')
        },
        async (args) => {
          try {
            const hubs = await this.agentContext!.getGlobalCentrality(args.limit);
            const formatted = hubs.map((h: any) => `Node: ${h.kbId} | Centrality Score: ${h.score}`).join('\n');
            return { content: [{ type: 'text', text: formatted || 'No hubs discovered yet.' }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );

      this.server.tool(
        'agentgit_simulate_merge',
        'Speculative Execution: High-performance Merkle-based conflict forecasting and blast radius analysis.',
        {
          source: z.string().describe('Source branch or ref'),
          target: z.string().describe('Target branch or ref')
        },
        async (args) => {
          try {
            const result = await this.repo.simulateMerge(args.source, args.target);
            const formatted = `
=== Speculative Merge: ${args.source} -> ${args.target} ===
LCA: ${result.lcaId || 'None'}
Status: ${result.hasConflicts ? '❌ CONFLICT' : '✅ CLEAN'}
Conflicts: ${result.conflicts.join(', ') || 'None'}
Affected Paths: ${result.affectedPaths.join(', ') || 'None'}
            `.trim();
            return { content: [{ type: 'text', text: formatted }] };
          } catch (e: any) {
            return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
          }
        }
      );
    }

    // ─── SYSTEM MAINTENANCE TOOLS ───
    
    this.server.tool(
      'agentgit_cache_stats',
      'View operations statistics for the in-memory LRU tree cache.',
      {},
      async () => {
        const stats = this.repo.getTreeCacheStats();
        return { content: [{ type: 'text', text: JSON.stringify(stats, null, 2) }] };
      }
    );

    this.server.tool(
      'agentgit_flush_telemetry',
      'Force flush the async telemetry queue. Useful before shutting down the Agent context.',
      {},
      async () => {
        const statsBefore = telemetryQueue.stats;
        await telemetryQueue.drain();
        return { content: [{ type: 'text', text: `Telemetry queue drained. Processed ${statsBefore.pending} pending items.` }] };
      }
    );
  }

  /**
   * Starts the MCP server via standard I/O streams.
   * This is how agent clients like Cursor or Claude Desktop connect natively.
   */
  async start() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
  }
}
