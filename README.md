# AgentGit

<p align="center">
  <img src="/Users/bozoegg/.gemini/antigravity/brain/54e7b4a0-2ccb-4e5f-a226-b53aebed2ae1/agentgit_hero_v2_1773320377716.png" width="600" alt="AgentGit Hero" />
</p>

<p align="center">
  <b>The Strategic Memory Layer for Agentic Swarms</b><br>
  <i>Native Firestore • Gemini Multimodal Vectors • Bidirectional Graph Intelligence</i>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Status-Alpha-orange.svg" alt="Status" />
  <img src="https://img.shields.io/badge/Powered_By-Google_Cloud-4285F4.svg" alt="Powered By" />
  <img src="https://img.shields.io/badge/AI_Native-True-blueviolet.svg" alt="AI Native" />
</p>

---

## 🏗 The Core Paradigm
AgentGit is a next-generation version control and memory system designed specifically for **Large Language Model (LLM) agents**. Unlike human-centric Git, AgentGit treats code and knowledge as a structured, queryable **Knowledge Graph**, enabling advanced agentic strategies like conflict detection, impact analysis, and self-compaction.

---

## 💎 Strategic Pillars

### 🧠 1. Graph-First Memory (Bidirectional Reasoning)
Standard databases are uni-directional; AgentGit is a full **Graph Engine**. 
- **The Strategy**: Every knowledge node maintains `inboundEdges`. This allows agents to perform **Impact Analysis** (what depends on this?) as easily as **Support Discovery** (what justifies this claim?).
- **The Tactics**: Use `traverse_graph` to find conflict chains or dependency bottlenecks across multiple hops in the lineage.

### 🌌 2. Multimodal Semantic Intelligence
Powered by **Gemini Embedding 2**, AgentGit maps text, code, images, and documents into a unified, high-dimensional vector space.
- **The Strategy**: Move beyond keyword matching to **Semantic Intent**. Agents find relevant historical context even if the technical terminology has shifted.
- **The Tactics**: A headless auto-embedding pipeline in `AgentContext` ensures every write is instantly searchable via `semantic_search`.

### 🐝 3. Swarm Intelligence & Speculative Execution
Designed for multi-agent collaboration where collisions and race conditions are inevitable.
- **The Strategy**: **Speculative Branching** via "Ghost Branches" allows agents to test hypotheses in safe, ephemeral isolation.
- **The Tactics**: **Swarm Mutexes** (Claim/Release) provide granular file locking to prevent parallel-write corruption.

### 📈 4. Economic & Environmental Transparency
Every agent action has a cost. AgentGit makes this cost a first-class citizen.
- **The Strategy**: **Self-Auditing Memory**. By recording token usage and cost per commit, agents can optimize their own behavior for maximum return on investment.
- **The Tactics**: `EnvironmentTracker` snapshots the LLM model ID and cost telemetry for every repository mutation.

---

## 🛠 Strategic Toolset (MCP)

| Category | Key Tools | Core Agentic Strategy |
|---|---|---|
| **Discovery** | `semantic_search`, `query_graph` | Finding "the needle" in massive histories via meaning. |
| **Reasoning** | `traverse_graph`, `node_centrality` | Identifying "hub" modules or critical breaking points. |
| **Integrity** | `merge_knowledge`, `decay_confidence` | Automatic memory cleanup and consensus building. |
| **Execution** | `create_ghost_branch`, `claim_file` | Speculative exploration and collision avoidance. |
| **Context** | `get_task_context`, `extract_subgraph` | Minimizing context window bloat via targeted extraction. |

---

## 📐 Architecture: The Unified DAG

AgentGit merges the Git DAG (Commits) with a Knowledge Graph (Nodes/Edges) in a single, high-performance Firestore hierarchy.

```mermaid
graph TD
    Repo["/repos/{repoId}"] --> Branches["/branches (SPECULATIVE)"]
    Repo --> Nodes["/nodes (GENETIC HISTORY)"]
    Repo --> KB["/knowledge (SEMANTIC GRAPH)"]
    
    KB -- "supports/contradicts" --> KB
    Nodes -- "tree_pointer" --> Files["/files (CAS BLOB)"]
    
    style KB fill:#7c4dff,stroke:#333,stroke-width:2px,color:#fff
    style Nodes fill:#00b0ff,stroke:#333,stroke-width:2px,color:#fff
    style Branches fill:#00e676,stroke:#333,stroke-width:2px,color:#fff
```

---

## ⚡ Quick Start

### 1. Installation
```bash
npm install agentgit
```

### 2. Implementation
```typescript
import { Connection, Workspace, AgentContext, EmbeddingService } from 'agentgit';

// Initialize with Gemini/Vertex AI Support
const embedding = new EmbeddingService();
const ctx = new AgentContext(ws, embedding);

// Perform Strategic Traversal
const impact = await ctx.traverseGraph("auth-v1", { 
  direction: 'inbound',
  edgeTypes: ['depends_on']
});
```

---

## 🎨 Practical Implementation Recipes

How do you *actually* use AgentGit's graph intelligence in a real-world swarm? Here are the most powerful patterns:

### 🧩 1. The "Impact Discovery" Pattern
Before an agent touches a core module, it performs an **Inbound Traversal** to find all downstream consumers.
- **Tactic**: `traverseGraph(targetId, { direction: 'inbound', edgeTypes: ['depends_on'] })`.
- **Value**: Prevents accidental regressions in high-stakes refactoring.

### 🚩 2. The "Consistency Guardrail" Pattern
When an agent learns a new rule or makes a decision, it checks for existing contradictions in the network.
- **Tactic**: `searchKnowledge(newFact)` + create a `contradicts` edge if an inconsistency exists.
- **Value**: Establishes a "distributed consensus" among independent agents.

### 🧬 3. The "Intelligent Onboarding" Pattern
A new agent joining a project queries for high-centrality "Hub" nodes to build its mental model of the codebase.
- **Tactic**: `getNodeCentrality(rootNodes)` + `extractSubgraph()` for the LLM context.
- **Value**: Speeds up agent task readiness from hours to seconds.

---

## ✅ Reliability & Scale
- **Backend**: Native Google Cloud Firestore integration.
- **Vector Search**: Zero-dependency, pure TypeScript cosine similarity for local-first reliability.
- **Verification**: 30+ automated checks covering BFS/DFS traversal, vector ranking, and edge bidirectional consistency.

<div align="center">
  <br>
  <sub>Built for the future of autonomous agentic systems.</sub>
</div>
