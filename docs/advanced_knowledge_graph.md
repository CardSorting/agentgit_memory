# Advanced Knowledge Graph: Semantic & Vector Intelligence

## 1. Overview
AgentGit's Knowledge Graph (KG) has evolved from a basic linking system into a sophisticated **Graph Intelligence Engine**. This document explains the core concepts, strategies, and implementation details of the refined memory layer, emphasizing bidirectional reasoning and multimodal semantic search via **Gemini Embedding 2**.

## 2. Core Concepts

### Bidirectional Graph Architecture
Unlike traditional key-value stores or simple uni-directional links, AgentGit maintains a full bidirectional relationship index:
- **`edges` (Outbound)**: Explicit relationships defined by the node (e.g., Node A *depends_on* Node B).
- **`inboundEdges` (Inbound)**: Automatic reverse index (e.g., Node B knows it is *pointed to* by Node A).
- **Strategy**: This enables agents to perform "Impact Analysis" (finding what relies on a piece of knowledge) and "Support Discovery" (finding the evidence for a claim) with equal efficiency.

### Semantic Edge Typing & Weighting
Edges are no longer generic links; they carry semantic intent and strength:
- **Types**: `supports`, `contradicts`, `blocks`, `depends_on`, `references`.
- **Weights (0.0–1.0)**: Numerical relevance scalars that allow agents to tune the signal-to-noise ratio during graph exploration.
- **Strategy**: This allows for **Conflict Detection** (following `contradicts` edges) and **Critical Path Analysis** (following `blocks` and `depends_on` edges).

### Multimodal Semantic Memory (Gemini Embedding 2)
AgentGit integrates **Gemini Embedding 2** to map knowledge into a unified, high-dimensional vector space:
- **Unified Space**: Text, images, audio, and documents (PDFs) are embedded into the same 768/1536/3072-dimensional space.
- **Semantic Search**: Replaces exact substring matching with **Cosine Similarity**. Agents can find knowledge based on "meaning" even if keywords don't match.
- **Auto-Embedding Pipeline**: Knowledge is auto-embedded upon creation and update. Search queries are auto-embedded in real-time.

### Ultra-Low Latency L1 Memory Buffers
To ensure graph traversals do not paralyze swarm execution with DB round-trips:
- **Global Memory Caches**: Read-heavy operations (`getKnowledge`, `traverseGraph`) are wrapped in strictly managed, in-memory `LRUCache` buffers.
- **Sub-ms Routing**: Multi-hop semantic queries traverse edges directly in Node RAM.
- **Stateful Profiles**: Agents maintain a `memoryLayer` array that is securely fetched from L1 cache upon connection, instantly loading personal rules without an API call.

---

## 3. Operational Strategies

### Graph Traversal & Context Discovery
The `traverseGraph` and `getTaskContext` operations use a multi-hop discovery strategy:
1. **Root Selection**: Start from a known task or KB ID.
2. **Filtered Hops**: Traverse N hops away, filtering by:
    - **Direction**: Search for causes (inbound) or consequences (outbound).
    - **Edge Type**: Focus on specific relationships (e.g., only "blocking" issues).
    - **Min Weight**: Discard low-relevance links to keep the context window tight.
3. **Context Assembly**: The discovered subgraph is serialized and injected into the agent's prompt, providing a perfect "contextual neighborhood."

### Knowledge Lifecycle & Confidence Management
To prevent memory staleness and duplication:
- **Confidence Decay**: A batch strategy to reduce the `confidence` score of older nodes over time. Stale knowledge naturally "fades" from retrieval ranking.
- **Knowledge Merging**: A strategy for consolidating redundant information. When two nodes are found to cover the same concept, `mergeKnowledge` folds them into one, unioning their tags and averaging their confidence.
- **Cleanup**: Deleting a node automatically triggers a graph-wide reconciliation to remove all dangling bidirectional references.

---

## 4. Implementation Recipes

### Auto-Tagging & Taxonomy Strategy
When adding knowledge, use a hierarchical tagging strategy to enable high-recall filtering:
- `type:feature`: Core functionality descriptions.
- `type:bug`: Root cause analysis and fixes.
- `layer:api`: Specifically for interface definitions.
- `status:deprecated`: Marking stale knowledge.

### Conflict Flagging (Strategic Blocking)
If an agent discovers a contradiction, it should explicitly link nodes with the `contradicts` type.
```typescript
await ctx.addKnowledge('conflict-001', 'rule', "This pattern is unsafe", {
  edges: [{ targetId: 'unsafe-node-id', type: 'contradicts', weight: 1.0 }]
});
```
This strategy prevents future agents from unknowingly repeating the same mistake.

### Smart Context Injection
Don't just dump the whole graph. Use `getTaskContext` to find the most relevant "bubble" of knowledge for the current objective.
- **Strategy**: 2 hops at 0.7+ weight.
- **Tactic**: Inject the resulting `KnowledgeBaseItem[]` directly into the system prompt's `## Context` section.

---

## 5. MCP Reference (Agent Tools)

Agents interact with the graph via these primary tools:

| Tool Category | Key Tools | Purpose |
|---|---|---|
| **Query & Search** | `query_graph`, `semantic_search` | Find knowledge by tags or semantic intent. |
| **Exploration** | `traverse_graph`, `node_centrality` | Explore relationships and identify "hub" nodes in sub-ms RAM. |
| **Lifecycle** | `update_knowledge`, `merge_knowledge` | Manage the "health" and accuracy of the memory layer. |
| **Context** | `append_memory_layer`, `extract_subgraph` | Stateful agent configuration and scoped subgraph extraction. |
| **Observability**| `context_cache_stats` | Audit internal L1 hit/miss rates. |

---

## 5. Implementation Notes
- **Infrastructure**: Backed by **Google Cloud Firestore**.
- **Vector Math**: Implemented in pure TypeScript (Cosine Similarity) for zero-dependency reliability.
- **Backend Support**: Seamlessly switches between **Gemini API** and **Vertex AI** via environment variables (`GEMINI_API_KEY` vs `GOOGLE_CLOUD_PROJECT`).
