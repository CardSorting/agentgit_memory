# AgentGit: The Strategic Memory Layer for Agentic Swarms

<p align="center">
  <b>Enterprise-Grade Context Infrastructure</b><br>
  <i>Native Firestore • Merkle-DAG Persistence • Bidirectional Graph Reasoning • Gemini Multimodal Vectors</i>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Status-Production_Hardened-success.svg" alt="Status" />
  <img src="https://img.shields.io/badge/Backend-Google_Cloud_Firestore-4285F4.svg" alt="Powered By" />
  <img src="https://img.shields.io/badge/Arch-V2_Hierarchical_Merkle-blueviolet.svg" alt="Architecture" />
</p>

---

## ❓ Why AgentGit?

**VectorDBs are flat and relationally blind.** They fail as soon as you scale past simple RAG. AgentGit is built for **High-Frequency Agentic Swarms** that require a deep, chronological, and structural understanding of their environment. 

While traditional Git was built for humans, **AgentGit is designed for AI Agents.** It transforms a repository into a relationally-aware **Knowledge Graph**, achieving sub-200ms context engineering for distributed intelligence.

> [!TIP]
> **Deep Dive**: Read our [Swarm Intelligence & Memory Model](file:///Users/bozoegg/Desktop/agentgit_memory/docs/swarm_intelligence.md) for a technical breakdown of the architecture.

---

## 💎 Strategic Pillars

### 🧠 1. Bidirectional Graph Reasoning
Standard memory layers are uni-directional. AgentGit implements a full **Semantic Graph Engine**:
- **Reverse Indexed Edges**: Every node tracks both `edges` (outbound) and `inboundEdges`.
- **HubCentrality**: Pre-computed `hubScore` allows agents to instantly identify "critical neurons" in the repo.
- **Relational Logic**: Support for `supports`, `contradicts`, `blocks`, and `depends_on` edge types.

### ⚡ 2. Hierarchical Merkle Architecture (V2)
AgentGit V2 replaces flat-file snapshots with recursive **Merkle Trees**:
- **O(log N) Performance**: Path resolution and tree merging skip unchanged branches with zero overhead.
- **Global CAS BLOBS**: All file content is stored in a Content-Addressable Storage (`_shared/files`) using SHA-256 for cross-repo deduplication.
- **Atomic Operations**: Commits, Merkle-merges, and status checks are transactional and ultra-fast.

### 🌌 3. Multimodal Semantic Intelligence
- **Native Gemini Integration**: Full support for `gemini-embedding-2-preview` via a built-in `EmbeddingService`.
- **Cosine Ranking**: High-dimensional vector search with fallback to substring matching.
- **Graph Augmentation**: Query results automatically include 1-hop neighbors from the knowledge graph for maximum LLM context.

### 🐝 4. Swarm-Scale Speculative Execution
- **Ghost Branches**: Ephemeral, diff-only branches (using `isEphemeral`) for hypothesis testing without DB bloat.
- **Swarm Mutexes**: 2-hour TTL-backed file claims (`claimFile`) prevent parallel-write collisions.
- **Speculative Merge Drivers**: Conflict forecasting at the hypothetical level via `simulateMerge`.

---

## 🛠 Strategic Toolset (MCP)

Agents interact with the memory layer via the **Model Context Protocol (MCP)**, invoking strategies directly:

| Category | Key Tools | Tactical Value |
|---|---|---|
| **Discovery** | `agentgit_semantic_search`, `agentgit_query_graph` | Find "the needle" via multimodal intent or graph tags. |
| **Reasoning** | `agentgit_traverse_graph`, `agentgit_blast_radius` | Forecast the semantic impact of a refactor. |
| **Integrity** | `agentgit_merge_knowledge`, `agentgit_decay_confidence` | Automatic memory pruning and consensus building. |
| **Execution** | `agentgit_create_ghost_branch`, `agentgit_claim_file` | Speculative exploration and swarm collision avoidance. |
| **Cognition** | `agentgit_get_agent_bundle`, `agentgit_spawn_task` | Establish agent state and dynamic budget guardrails. |
| **Observability** | `agentgit_get_telemetry`, `agentgit_cache_stats` | Monitor RAM hits (L1 Cache) and economic audits. |

---

## 📐 Architecture: The Firestore DAG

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

## ⚡ Scalability & Reliability
- **Extreme L1 Caching**: 100% Cache-saturated RAM processing for nodes, refs, files, and trees.
- **Economic Guardrails**: Default $5.00 task budgets scaled by complexity to prevent autonomous runaway costs.
- **Transactional Integrity**: All branch and file operations are wrapped in `runTransaction` with `TaskMutex` locks.
- **Verification**: Passes full architectural stress tests and `tsc --noEmit`.

---
<div align="center">
  <br>
  <sub>Built for the high-frequency future of autonomous agentic systems.</sub>
</div>
quency future of autonomous agentic systems.</sub>
</div>
