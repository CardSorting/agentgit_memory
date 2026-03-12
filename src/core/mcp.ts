import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import type { Repository } from './repository.js';

export class AgentGitMCP {
  private server: McpServer;
  private repo: Repository;

  constructor(repo: Repository) {
    this.repo = repo;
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
          return { content: [{ type: 'text', text: files.join('\n') }] };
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
        message: z.string().describe('Commit message')
      },
      async (args) => {
        try {
          const commitId = await this.repo.files().writeFile(args.branch, args.path, args.content, 'AgentGitMCP', { message: args.message });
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
      'List commit history for a branch',
      {
        branch: z.string().describe('Branch name'),
        limit: z.number().optional().default(10).describe('Max number of commits to return')
      },
      async (args) => {
        try {
          const history = await this.repo.history(args.branch, args.limit);
          const formatted = history.map(h => `[${h.id.substring(0, 7)}] ${h.author}: ${h.message} (${h.timestamp.toDate().toISOString()})`).join('\n');
          return { content: [{ type: 'text', text: formatted || 'No history found.' }] };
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
