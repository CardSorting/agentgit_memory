# AgentGit

![AgentGit Hero](/Users/bozoegg/.gemini/antigravity/brain/effb5093-0a75-4893-9dd3-262e1e776ee9/agentgit_hero_1773295051526.png)

### AI-Native Version Control & Memory Layer
*Powered by Firebase/Firestore*

AgentGit is a next-generation version control system designed from the ground up for **Large Language Model (LLM) agents**. It provides a git-style branching and commit model directly on top of managed cloud storage, enabling agents to maintain persistent memory, explore experimental code paths, and collaborate with zero permission friction.

---

## 💎 Premium Features

### 🚀 Zero-Permission Architecture
Isolation is achieved via the Firestore path hierarchy (`userId/projectId`). Once an agent connects, it has **complete repo scope authority** — no complex ACLs, approval flows, or SSH key management.

### 🤖 Native MCP Support
Connect AgentGit to your favorite AI tools (like Cursor, Claude Desktop, or Windsurf) via the **Model Context Protocol (MCP)**.
- `agentgit_list_files`: Real-time repo browsing.
- `agentgit_diff`: Instant comparison between refs.
- `agentgit_history`: Full lineage tracking.
- `agentgit_status`: Repo health overview.

### 📊 Intelligence Telemetry
Every commit is enriched with system-level context and usage tracking.
- **Cost Estimation**: Automatic calculation of LLM API costs per commit.
- **Environment Tracking**: OS, Node version, and timestamp snapshots.
- **Usage Reports**: Generate detailed summaries of agent resource consumption.

---

## 🏗 Architecture

AgentGit uses a structured document hierarchy in Firestore to represent the repository state.

```mermaid
graph TD
    User["/users/{userId}"] --> Project["/projects/{projectId}"]
    Project --> Repo["/repos/{repoId}"]
    Repo --> Branches["/branches (Heads)"]
    Repo --> Nodes["/nodes (Commits)"]
    Repo --> Files["/files (Blobs)"]
    Repo --> Tags["/tags (Snapshots)"]
    
    Nodes -- id:parentId --> Nodes
    Nodes -- contains --> Tree["File Hash Tree"]
```

---

## ⚡ Quick Start

### Installation
```bash
npm install agentgit
```

### Basic Usage
```typescript
import { Connection, Workspace, AgentGitMCP } from 'agentgit';

const conn = new Connection({ projectId: 'your-gcp-project' });
const ws = new Workspace(conn, 'agent-alice', 'my-project');
await ws.init();

const repo = await ws.createRepo('core-engine');

// Start the MCP Server
const mcp = new AgentGitMCP(repo);
await mcp.start();

// Write a file with usage tracking
await repo.files().writeFile('main', 'index.ts', 'console.log("Hello AI")', 'Agent1', {
  usage: { promptTokens: 450, completionTokens: 120, modelId: 'gpt-4o' }
});

// View the usage report
const status = await repo.status('main');
console.log(`Commit ${status.headNodeId} cost: $${status.usage?.totalCost}`);
```

---

## 🛠 Advanced Toolset

| Method | Description |
|---|---|
| `merge()` | Multi-way merge with conflict detection. |
| `rebase()` | Replay history onto a new base. |
| `cherryPick()` | Selectively apply specific commits. |
| `bisect()` | Automated binary search for bad commits. |
| `stash()` | Temporary state storage without commits. |
| `summarize()` | Memory compaction for long histories. |

---

<div align="center">
  <sub>Built for the future of agentic coding.</sub>
</div>
