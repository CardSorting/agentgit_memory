# AgentGit

<p align="center">
  <b>The Strategic Memory Layer for Agentic Swarms</b><br>
  <i>Native Firestore • Merkle-DAG Persistence • Bidirectional Graph Intelligence • Gemini Vectors</i>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Status-Production_Hardened-success.svg" alt="Status" />
  <img src="https://img.shields.io/badge/Backend-Google_Cloud_Firestore-4285F4.svg" alt="Backend" />
  <img src="https://img.shields.io/badge/Arch-V2_Hierarchical_Merkle-blueviolet.svg" alt="Architecture" />
</p>

---

## ❓ Why AgentGit?

**VectorDBs are flat document indexes.** They fail as soon as you ingest complex enterprise data and high-frequency agentic signals. Similarity is not relevance. Traditional version control (Git) was built for humans using terminals; **AgentGit is built for AI agents using APIs.**

In a world where agents perform thousands of micro-tasks per hour, the bottleneck isn't the code—it's the **Context**. AgentGit solves the "Context Tax" by transforming a flat repository into a relationally-aware **Knowledge Graph**, achieving end-to-end context engineering with sub-200ms latency.

> [!TIP]
> **Technical Deep Dive**: Read our [Swarm Intelligence & Memory Model](file:///Users/bozoegg/Desktop/agentgit_memory/docs/swarm_intelligence.md) document for a breakdown of the Merkle-DAG architecture.

### 🚀 Developer Impact: From Hours to Milliseconds

| Activity | Traditional Workflow (Legacy) | AgentGit Workflow (Agent-Native) |
|---|---|---|
| **Discovery** | Manual `grep`, dependency hunting. | **Semantic Search**: Find intent via `agentgit_semantic_search`. |
| **Refactoring** | Guessing impact, waiting for CI. | **Graph Traversal**: 100% impact radius via `agentgit_traverse_graph`. |
| **Onboarding** | Days of "ramping up" and reading. | **Instant Context**: Zero-to-readiness via `agentgit_get_agent_bundle`. |
| **Scaling** | Human-managed merge conflicts. | **Swarm Mutexes**: Speculative branching with zero collisions. |
| **Audit** | Manual `git blame` and history logs. | **Telemetry**: Real-time cost, token, and environment auditing. |
| **Performance** | Network-bound API calls. | **L1 Memory Caches**: 100% cache-saturated Sub-ms tree lookups. |

---

## 💎 Strategic Pillars

### 🧠 1. Bidirectional Graph Reasoning
AgentGit replaces flat history with a full **Semantic Graph Engine**:
- **Reverse Indexed Edges**: Every node tracks both `edges` (outbound) and `inboundEdges` (inbound), enabling bidirectional impact analysis.
- **HubCentrality**: Pre-computed `hubScore` allows agents to instantly identify "critical neurons" using `agentgit_get_top_hubs`.
- **Relational Logic**: Use `supports`, `contradicts`, `blocks`, and `depends_on` edges to justify claims or identify bottlenecks.

### ⚡ 2. Hierarchical Merkle Architecture (V2)
The V2 engine replaces flat-file snapshots with recursive **Merkle Trees**:
- **O(log N) Performance**: Path resolution (`resolvePathToHash`) and tree merging skip unchanged directories with zero overhead.
- **Global CAS BLOBS**: All file content is stored in a Content-Addressable Storage (`_shared/files`) for cross-repo deduplication.
- **Mark-and-Sweep GC**: Automated reachability analysis ensures zero storage overhead for orphaned trees.

### 🌌 3. Multimodal Semantic Intelligence
- **Native Gemini Integration**: Full support for `gemini-embedding-2-preview` for high-dimensional vector mapping.
- **Cosine Ranking**: Ranking results by similarity with automatic fallback to substring matching.
- **Graph Augmentation**: `agentgit_query_graph` can automatically include 1-hop neighbors, expanding the LLM context window with relevant structural metadata.

### 🐝 4. Swarm-Scale Speculative Execution
- **Ghost Branches**: Ephemeral, diff-only branches (via `isEphemeral`) for hypothesis testing without DB bloat.
- **Swarm Mutexes**: 2-hour TTL-backed file claims (`agentgit_claim_file`) prevent parallel-write collisions.
- **Speculative Merge Drivers**: Conflict forecasting at the hypothetical level via `agentgit_simulate_merge`.

---

## 🛠 Strategic Toolset (MCP)

Agents interact with the memory layer via the **Model Context Protocol (MCP)**:

| Category | Key Tools | Tactical Strategy |
|---|---|---|
| **Discovery** | `agentgit_semantic_search`, `agentgit_query_graph` | Finding "the needle" via multimodal meaning and graph tags. |
| **Reasoning** | `agentgit_traverse_graph`, `agentgit_blast_radius` | Identifying "hub" modules or critical breaking points in refactors. |
| **Integrity** | `agentgit_merge_knowledge`, `agentgit_decay_confidence` | Automatic memory cleanup, consensus building, and noise reduction. |
| **Execution** | `agentgit_create_ghost_branch`, `agentgit_claim_file` | Speculative exploration and swarm-wide collision avoidance. |
| **Cognition** | `agentgit_get_agent_bundle`, `agentgit_spawn_task` | Instant agent initialization and dynamic budget guardrails. |
| **Observability** | `agentgit_get_telemetry`, `agentgit_cache_stats` | Monitoring system health and L1 memory RAM hits. |

---

## 📐 Architecture: The Unified DAG

AgentGit merges the Git DAG (Commits) with a Knowledge Graph (Nodes/Edges) in a high-performance Firestore hierarchy.

```mermaid
graph TD
    Repo["/repos/{repoId}"] --> Branches["/branches (SPECULATIVE/GHOST)"]
    Repo --> Nodes["/nodes (GENETIC HISTORY)"]
    Repo --> KB["/knowledge_bases/{userId} (SEMANTIC GRAPH)"]
    Repo --> Trees["/trees (MERKLE SNAPSHOTS)"]
    
    KB -- "supports/contradicts" --> KB
    Trees -- "CAS_POINTER" --> Files["/_shared/files (SHA-256 BLOBS)"]
    
    style KB fill:#7c4dff,stroke:#333,stroke-width:2px,color:#fff
    style Nodes fill:#00b0ff,stroke:#333,stroke-width:2px,color:#fff
    style Branches fill:#00e676,stroke:#333,stroke-width:2px,color:#fff
```

---

## 🎨 Practical Implementation Recipes

### 🧩 1. The "Impact Discovery" Pattern
Before an agent touches a core module, it performs an **Inbound Traversal** to find all downstream consumers.
- **Tactic**: `agentgit_traverse_graph(targetId, { direction: 'inbound', edgeTypes: ['depends_on'] })`.
- **Value**: Prevents accidental regressions in high-stakes refactoring.

### 🚩 2. The "Consistency Guardrail" Pattern
When an agent learns a new rule or makes a decision, it checks for existing contradictions in the network.
- **Tactic**: `agentgit_query_graph(newFact)` + create a `contradicts` edge if an inconsistency exists.
- **Value**: Establishes a "distributed consensus" among independent agents.

### 🧬 3. The "Intelligent Onboarding" Pattern
A new agent joining a project queries for high-centrality "Hub" nodes to build its mental model of the codebase.
- **Tactic**: `agentgit_get_top_hubs(limit: 10)` + `agentgit_extract_subgraph()` for the LLM context.
- **Value**: Speeds up agent task readiness from hours to seconds.

---

## 🧬 A Day in the Life of an Agent

1.  **Massive Onboarding (O(1))**: Assigned a bug in `auth.ts`, the agent calls `agentgit_get_top_hubs` to instantly retrieve pre-computed "Hub" nodes, bypassing expensive scans. 
2.  **Speculative Forecasting**: Before touching code, it calls `agentgit_simulate_merge` to forecast the "Blast Radius" of its proposed fix, identifying semantically coupled files across the repo.
3.  **Ghost Branch Hypothesis**: The agent creates a **Ghost Branch** (`fix-auth-ghost`) to test the hypothesis. These use a pointer-only model, ensuring zero DB bloat.
4.  **High-Throughput Guard**: It calls `agentgit_claim_file` with a 2-hour TTL, ensuring safe execution in a dense agent swarm.
5.  **Autonomous Audit**: After completion, the agent calls `agentgit_get_telemetry` to verify the task hit its "Context Budget" (tokens/cost), maintaining swarm-wide accountability.

---

## ✅ Reliability & Scale
- **Transactional Consistency**: Unified "Unit-of-Work" for all file and commit operations via `runTransaction`.
- **Extreme L1 Caching**: 100% Cache-saturated `resolveRef`, `nodeCache`, and `treeCache` eliminating DB IO bottlenecks.
- **Economic Guardrails**: Real-time budget tracking ($5.00 default) scaled by task complexity.
- **Verification**: Fully production-ready, passing all architectural stress tests.

---

<div align="center">
  <br>
  <sub>Built for the high-frequency future of autonomous agentic systems.</sub>
</div>
