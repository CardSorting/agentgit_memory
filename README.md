# AgentGit

![AgentGit Hero](/Users/bozoegg/.gemini/antigravity/brain/effb5093-0a75-4893-9dd3-262e1e776ee9/agentgit_hero_1773295051526.png)

### The Strategic Memory Layer for Agentic Swarms
*Native Firestore • Gemini Multimodal Vectors • Bidirectional Graph Intelligence*

AgentGit is a next-generation version control and memory system designed specifically for **Large Language Model (LLM) agents**. Unlike human-centric Git, AgentGit treats code and knowledge as a structured, queryable **Knowledge Graph**, enabling advanced agentic strategies like conflict detection, impact analysis, and self-compaction.

---

## 🏗 Core Strategic Pillars

### 1. Graph-First Memory (Bidirectional Reasoning)
Standard databases are uni-directional; AgentGit is a full **Graph Engine**. 
- **Strategy**: Every knowledge node maintains `inboundEdges`. This allows agents to perform **Impact Analysis** (what depends on this?) as easily as **Support Discovery** (what justifies this claim?).
- **Tactics**: Use `traverse_graph` to find conflict chains or dependency bottlenecks across N-hops.

### 2. Multimodal Semantic Intelligence
Powered by **Gemini Embedding 2**, AgentGit maps text, code, images, and documents into a unified vector space.
- **Strategy**: Move beyond keyword matching to **Semantic Intent**. Agents find relevant historical context even if the technical terminology has shifted.
- **Tactics**: Auto-embedding pipeline in `AgentContext` ensures every write is instantly searchable via `semantic_search`.

### 3. Swarm Intelligence & Speculative Execution
Designed for multi-agent collaboration where collisions are inevitable.
- **Strategy**: **Speculative Branching** via "Ghost Branches" allows agents to test hypotheses in isolation.
- **Tactics**: **Swarm Mutexes** (Claim/Release) prevent race conditions during high-frequency parallel writes.

### 4. Economic & Environmental Transparency
Every agent action has a cost. AgentGit makes this cost a first-class citizen.
- **Strategy**: **Self-Auditing Memory**. By recording token usage and cost per commit, agents can optimize their own behavior for ROI.
- **Tactics**: `EnvironmentTracker` snapshots the LLM model ID and cost telemetry for every repository mutation.

---

## 🛠 Strategic Toolset (MCP)

| Category | Key Tools | Agentic Strategy |
|---|---|---|
| **Discovery** | `semantic_search`, `query_graph` | Finding "the needle" in massive histories via meaning. |
| **Reasoning** | `traverse_graph`, `node_centrality` | Identifying "hub" modules or critical breaking points. |
| **Integrity** | `merge_knowledge`, `decay_confidence` | Automatic memory cleanup and consensus building. |
| **Execution** | `create_ghost_branch`, `claim_file` | speculative exploration and collision avoidance. |
| **Context** | `get_task_context`, `extract_subgraph` | Minimizing context window bloat via targeted extraction. |

---

## 📐 Architecture: The Unified DAG

AgentGit merges the Git DAG (Commits) with a Knowledge Graph (Nodes/Edges) in a single Firestore hierarchy.

```mermaid
graph TD
    Repo["/repos/{repoId}"] --> Branches["/branches (SPECULATIVE)"]
    Repo --> Nodes["/nodes (GENETIC HISTORY)"]
    Repo --> KB["/knowledge (SEMANTIC GRAPH)"]
    
    KB -- "supports/contradicts" --> KB
    Nodes -- "tree_pointer" --> Files["/files (CAS BLOB)"]
    
    style KB fill:#f9f,stroke:#333,stroke-width:2px
    style Nodes fill:#bbf,stroke:#333,stroke-width:2px
```

---

## ⚡ Quick Start

### Installation
```bash
npm install agentgit
```

### Strategic Initialization
```typescript
import { Connection, Workspace, AgentContext, EmbeddingService } from 'agentgit';

// 1. Initialize with Gemini/Vertex AI Support
const embedding = new EmbeddingService();
const ctx = new AgentContext(ws, embedding);

// 2. Perform Semantic Search
const results = await ctx.searchKnowledge("How does the auth flow work?");

// 3. Strategic Traversal
const impact = await ctx.traverseGraph("auth-v1", { direction: 'inbound' });
```

---

<div align="center">
  <sub>Built for the future of autonomous agentic systems.</sub>
</div>
