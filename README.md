# AgentGit

<p align="center">
  <img src="/Users/bozoegg/Desktop/agentgit_memory/agentgit_swarm_memory_infographic_v2_premium_1773321615842.png" width="600" alt="AgentGit Hero" />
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

## ❓ Why AgentGit?

Traditional version control (Git) was built for humans using terminals. **AgentGit is built for AI agents using APIs.** 

In a world where agents perform thousands of micro-tasks per hour, the bottleneck isn't the code—it's the **Context**. AgentGit solves the "Context Tax" by transforming a flat repository into a high-fidelity **Knowledge Graph**.

> [!TIP]
> **Deep Dive**: Read our [Swarm Intelligence & Memory Model](file:///Users/bozoegg/Desktop/agentgit_memory/docs/swarm_intelligence.md) document for a technical breakdown of the architecture.

<p align="center">
  <img src="/Users/bozoegg/.gemini/antigravity/brain/54e7b4a0-2ccb-4e5f-a226-b53aebed2ae1/agentgit_swarm_memory_infographic_v2_premium_1773321615842.png" width="600" alt="Swarm Memory Infographic" />
</p>

### 🚀 Developer Impact: From Hours to Milliseconds

| Activity | Traditional Workflow (Legacy) | AgentGit Workflow (Agent-Native) |
|---|---|---|
| **Discovery** | Manual `grep`, dependency hunting, reading docs. | **Semantic Query**: Find exact logic via intent/meaning. |
| **Refactoring** | Guessing impact, waiting for CI failures. | **Graph Traversal**: 100% confidence in impact radius. |
| **Onboarding** | Days of reading and "ramping up". | **Instant Context**: Zero-to-readiness via subgraph extraction. |
| **Scaling** | Human-managed merge conflicts and reviews. | **Swarm Mutexes**: Speculative branching with zero collisions. |
| **Audit** | Manual history logs and git blame. | **Telemetry**: Real-time cost, token, and environment auditing. |

---

## 💎 Strategic Pillars

### 🧠 1. Graph-First Memory (Bidirectional Reasoning)
Standard databases are uni-directional; AgentGit is a full **Graph Engine**. 
- **The Strategy**: Every knowledge node maintains `inboundEdges`. This allows agents to perform **Impact Analysis** (what depends on this?) as easily as **Support Discovery** (what justifies this claim?).
- **The Tactics**: Use `traverse_graph` to find conflict chains or dependency bottlenecks.

### 🌌 2. Multimodal Semantic Intelligence
- **The Strategy**: Maps text, code, images, and documents into a unified, high-dimensional vector space via **Gemini Embedding 2**.
- **The Tactics**: Headless auto-embedding pipeline in `AgentContext` ensures every write is instantly searchable via `semantic_search`.

### 🐝 3. Swarm Intelligence & Speculative Execution
- **The Strategy**: **Speculative Branching** via "Ghost Branches" allows agents to test hypotheses in safe, ephemeral isolation.
- **The Tactics**: **Swarm Mutexes** (Claim/Release) prevent parallel-write corruption during high-frequency parallel writes.

---

## 🛠 Strategic Toolset (MCP)

Agents interact with the memory layer via the **Model Context Protocol (MCP)**, invoking strategies directly:

| Category | Key Tools | Core Agentic Strategy |
|---|---|---|
| **Discovery** | `semantic_search`, `query_graph` | Finding "the needle" via meaning, not just keywords. |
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

## 🎨 Practical Implementation Recipes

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

## 🧬 A Day in the Life of an Agent

How does AgentGit fundamentally change how an agent solves a task?

1.  **Onboarding**: The agent is assigned a bug in `auth.ts`. It calls `agentgit_node_centrality` to find the most important service nodes and `agentgit_semantic_search` to find similar past bugs.
2.  **Hypothesis**: The agent creates a **Ghost Branch** (`fix-auth-ghost`) to experiment without bloat.
3.  **Impact Analysis**: Before modifying a shared helper, it calls `agentgit_traverse_graph` (Inbound) to find all 12 dependent modules that might break.
4.  **Safe Editing**: It calls `agentgit_claim_file` on `auth.ts` to ensure no other agent in the swarm interferes during the refactor.
5.  **Audit**: After committing, the agent checks its own **Telemetry** to ensure the token usage was within the task's budget.

---

## ✅ Reliability & Scale
- **Backend**: Native Google Cloud Firestore integration.
- **Vector Search**: Zero-dependency, pure TypeScript cosine similarity.
- **Verification**: 30+ automated checks covering BFS/DFS traversal, vector ranking, and edge bidirectional consistency.

<div align="center">
  <br>
  <sub>Built for the future of autonomous agentic systems.</sub>
</div>
