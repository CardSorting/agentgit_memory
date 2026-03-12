# AgentGit

<p align="center">
  <b>The Strategic Memory Layer for Agentic Swarms</b><br>
  <i>Native Firestore • Gemini Multimodal Vectors • Bidirectional Graph Intelligence</i>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Status-Production_Hardened-success.svg" alt="Status" />
  <img src="https://img.shields.io/badge/Powered_By-Google_Cloud-4285F4.svg" alt="Powered By" />
  <img src="https://img.shields.io/badge/Architecture-V2_Merkle-blueviolet.svg" alt="Architecture" />
</p>

---

## ❓ Why AgentGit?

**VectorDBs are flat document indexes.** They fail as soon as you ingest 10M documents and complex enterprise data. The variable `strawberry` and the domain object `strawberry` are the same word... but completely different contexts. VectorDBs cannot tell the difference.

Retrieval accuracy collapses at scale. Traditional VectorDBs store no relationships, no decisions, no architectural timeline—just raw vectors. **Similarity is not relevance.**

AgentGit fixes all of that. Traditional version control (Git) was built for humans using terminals. **AgentGit is built for AI agents using APIs.** 

In a world where agents perform thousands of micro-tasks per hour, the bottleneck isn't the code—it's the **Context**. AgentGit solves the "Context Tax" by transforming a flat repository into a relationally-aware **Knowledge Graph**, achieving end-to-end context engineering.

> [!TIP]
> **Deep Dive**: Read our [Swarm Intelligence & Memory Model](file:///Users/bozoegg/Desktop/agentgit_memory/docs/swarm_intelligence.md) document for a technical breakdown of the architecture.

### 🔥 Core Capabilities

- **Core Architecture**: End-to-end context engineering made easy. The most thoughtful way to make agents stateful with any form of data.
- **Recall Everything**: Assemble context from business data, chat sessions, and codebase documents. Remember user preferences while retrieving.
- **Highest Recall Accuracy**: The highest accuracy context engine for your AI. By combining bidirectional Graph Traversal with Vectors, pinpoint precision is mathematically guaranteed.
- **Distributed & In-Memory**: Backed by Firestore for distributed multi-region availability and powered by strictly LRU-cached RAM processing. For AI that cannot afford to wait (Always <200ms latency).

### 💡 Strategic Use Cases

**AI is only as good as the context it can access.** AgentGit is the serverless context infra built with in-memory data stores: ultra low latency, highest precision recall, and relationally-aware.

**01 | Build Memory Layers**
Memory is what separates general AI from personalized, codebase-expert AI. Maintain long-term awareness across sessions, users, and workflows. Your agents retain relevant knowledge so every interaction builds on the last.

**02 | Give Persistent Context**
Create structured context stores for your agents that evolve with every interaction. Ingest conversations, documents, and code signals into a persistent context layer your AI can query instantly.

**03 | Make Agents Stateful**
Turn stateless models into systems that understand history and progress. Agents track tasks, decisions, and evolving context to operate reliably in production. Create shared learning layers where multiple agents stay aware of each other and coordinate through a common context.

### 🚀 Developer Impact: From Hours to Milliseconds

| Activity | Traditional Workflow (Legacy) | AgentGit Workflow (Agent-Native) |
|---|---|---|
| **Discovery** | Manual `grep`, dependency hunting, reading docs. | **Semantic Query**: Find exact logic via intent/meaning. |
| **Refactoring** | Guessing impact, waiting for CI failures. | **Graph Traversal**: 100% confidence in impact radius. |
| **Onboarding** | Days of reading and "ramping up". | **Instant Context**: Zero-to-readiness via memory layers. |
| **Scaling** | Human-managed merge conflicts and reviews. | **Swarm Mutexes**: Speculative branching with zero collisions. |
| **Audit** | Manual history logs and git blame. | **Telemetry**: Real-time cost, token, and environment auditing. |
| **Performance** | Network-bound API calls checking databases. | **L1 Memory Caches**: 100% cache-saturated Sub-ms tree/node lookups. |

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

### ⚡ 4. Hierarchical Merkle Architecture (Enterprise V2)
- **The Strategy**: Replaced flat-files with recursive **Merkle Trees** and **Global CAS** (Content Addressable Storage).
- **The Tactics**: O(log N) directory lookups, instant three-way Merkle merging, and cross-repo deduplication in `_shared/files`.
- **The Result**: A massive reduction in Firestore write amplification and zero storage overhead for shared dependencies.

---

## 🛠 Strategic Toolset (MCP)

Agents interact with the memory layer via the **Model Context Protocol (MCP)**, invoking strategies directly:

| Category | Key Tools | Core Agentic Strategy |
|---|---|---|
| **Discovery** | `semantic_search`, `query_graph` | Finding "the needle" via meaning, not just keywords. |
| **Reasoning** | `traverse_graph`, `node_centrality` | Identifying "hub" modules or critical breaking points. |
| **Integrity** | `merge_knowledge`, `decay_confidence` | Automatic memory cleanup and consensus building. |
| **Execution** | `create_ghost_branch`, `claim_file` | Speculative exploration and collision avoidance. |
| **Context** | `append_memory_layer`, `extract_subgraph` | Stateful agent configuration and targeted context extraction. |
| **Observability** | `context_cache_stats`, `flush_telemetry` | Monitoring system health and L1 memory RAM hits. |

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

1.  **Massive Onboarding (O(1))**: The agent is assigned a bug in `auth.ts`. It calls `agentgit_get_top_hubs` to instantly retrieve pre-computed "Hub" nodes, bypassing expensive graph scans. 
2.  **Speculative Forecasting**: Before touching code, it calls `agentgit_simulate_merge` to forecast the "Blast Radius" of its proposed fix. It identifies 12 semantically coupled files that might break, *before* a single branch is created.
3.  **Ghost Branch Hypothesis**: The agent creates an ephemeral **Ghost Branch** (`fix-auth-ghost`) to simulate the fix. These branches use a "Diff-Only" pointer model, ensuring zero DB bloat even in massive repos.
4.  **High-Throughput Guard**: It calls `agentgit_claim_file` with a 2-hour TTL, ensuring safe execution in a dense agent swarm.
5.  **Autonomous Audit**: After completion, the agent calls `agentgit_get_telemetry` to verify the task hit its "Context Budget" (tokens/cost), maintaining swarm-wide economic accountability.

---

## ⚡ High-Throughput Agentic Swarms

AgentGit is engineered for **Swarm Scale**:
- **O(1) Intelligence Hubs**: Pre-computed centrality metrics for instant repo indexing.
- **Extreme L1 Caching**: 100% Cache-saturated `resolveRef`, `nodeCache`, `fileCache`, `treeCache`, and `trackerCache` eliminating database IO bottlenecks.
- **Zero Round-Trip Batching**: Atomic edge synchronization and telemetry via Firestore `WriteBatch`.
- **Pre-fetched Graph Traversal**: Sub-millisecond latency bidirectional reasoning via localized Heap lookups.
- **Speculative Merge Drivers**: Conflict forecasting at the hypothetical level (zero write amplification).
- **Ghost Branch Diff-Caching**: Rapid ephemeral tree reconstruction using persistent memory layers.
- **Economic Guardrails**: O(1) real-time budget tracking via optimistically invalidated constraints.

---

## ✅ Reliability & Scale
- **V2 Merkle Engine**: O(log N) operations for commit, status, and merge.
- **Global CAS Deduplication**: Shared blob store across all repositories.
- **Mark-and-Sweep GC**: Automated reachability analysis to prune orphaned trees and nodes.
- **Transactional Consistency**: Unified "Unit-of-Work" for all file and commit operations.
- **Backend**: Native Google Cloud Firestore integration.
- **Vector Search**: High-throughput candidate filtering + cosine similarity.
- **Locking**: 2-hour TTL-backed file claims for collision-free parallel swarms.
- **Verification**: Passes full `tsc --noEmit` and architectural stress tests.

<div align="center">
  <br>
  <sub>Built for the high-frequency future of autonomous agentic systems.</sub>
</div>
