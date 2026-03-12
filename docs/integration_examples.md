# AgentGit: Integration Examples & Use Cases

This document provides concrete, real-world examples of how to integrate AgentGit into an agentic workflow.

---

## 1. Automated "Impact Analysis" for Coding Agents

**The Scenario**: An agent is tasked with refactoring a core utility function.
**The Strategy**: Before touching code, the agent uses the Knowledge Graph to find all downstream dependencies and potential breaking points.

### Implementation Snippet
```typescript
import { AgentContext } from 'agentgit';

async function performImpactAnalysis(ctx: AgentContext, filePath: string) {
  // 1. Find the knowledge node associated with this file
  const nodes = await ctx.searchKnowledge(filePath, ['file-overview']);
  if (nodes.length === 0) return;

  // 2. Strategic Traversal: Find everything that "depends_on" this file (Inbound Hops)
  const impactGraph = await ctx.traverseGraph(nodes[0].itemId, {
    direction: 'inbound',
    edgeTypes: ['depends_on'],
    maxDepth: 2
  });

  console.log(`Potential impact on ${impactGraph.nodes.length} downstream components.`);
  return impactGraph.nodes.map(n => n.content); // Injected into LLM context
}
```

---

## 2. Self-Healing Documentation (Auto-Sync)

**The Scenario**: A repository's documentation frequently drifts from the implementation.
**The Strategy**: An agent watches every commit and automatically updates the Knowledge Graph nodes associated with changed files.

### Implementation Snippet
```typescript
async function syncKnowledgeOnCommit(ctx: AgentContext, commitId: string) {
  const commit = await ctx.getCommit(commitId);
  
  for (const [path, blobId] of Object.entries(commit.tree)) {
    const content = await ctx.readFile(blobId);
    
    // Auto-update or create knowledge node for this file
    // Gemini Embedding 2 will auto-re-embed the content
    await ctx.updateKnowledge(`doc-${path}`, {
      content: `Implementation details for ${path}:\n${content}`,
      tags: ['auto-generated', 'source-doc'],
      metadata: { lastCommit: commitId }
    });
  }
}
```

---

## 3. Intelligent Onboarding (The "Zero-to-Context" Strategy)

**The Scenario**: A new agent joins a massive project with 10k+ files.
**The Strategy**: instead of reading the whole repo, the agent performs a semantic query for "What are the high-level architecture decisions?" and explores the graph outward.

### Implementation Snippet
```typescript
async function onboardAgent(ctx: AgentContext) {
  // 1. Semantic Search for architectural foundations
  const anchors = await ctx.searchKnowledge(
    "architecture design decisions and core patterns", 
    ['architecture'], 
    5
  );

  // 2. Discover the "Hubs" (Centrality)
  const hubs = [];
  for (const anchor of anchors) {
    const centrality = await ctx.getNodeCentrality(anchor.itemId);
    if (centrality.total > 5) hubs.push(anchor);
  }

  // 3. Extract Subgraph for the LLM
  const onboardingContext = await ctx.extractSubgraph(hubs.map(h => h.itemId), 1);
  return onboardingContext; // Provides a mental map of the project to the agent
}
```

---

## 4. Conflict Resolution & Consistency Guardrails

**The Scenario**: Two agents are working on related files. Agent B might introduce a pattern that contradicts Agent A's earlier decision.
**The Strategy**: Using `contradicts` edges to flag inconsistencies before they are committed.

### Implementation Snippet
```typescript
async function checkConsistency(ctx: AgentContext, newFact: string) {
  // 1. Search for existing related knowledge
  const related = await ctx.searchKnowledge(newFact, [], 3);

  // 2. Manually or agentically flag contradictions
  for (const node of related) {
    if (isContradictory(newFact, node.content)) {
      await ctx.addKnowledge('auto', 'rule', newFact, {
        edges: [{ targetId: node.itemId, type: 'contradicts', weight: 1.0 }],
        tags: ['conflict-warning']
      });
      return false; // Stop the commit
    }
  }
  return true;
}
```

---

## 5. Summary Compaction (Preventing Context Bloat)

**The Scenario**: A long-running task has 500 minor commits, filling the agent's history.
**The Strategy**: Periodically "folding" history into high-level summaries.

### Implementation Snippet
```typescript
async function compactTaskMemory(ctx: AgentContext, taskId: string) {
  const history = await ctx.getHistoryFromTask(taskId); 
  // Summarize logic...
  
  await ctx.addKnowledge(`summary-${taskId}`, 'fact', "Summary content...", {
    tags: ['compaction', taskId],
    edges: history.map(h => ({ targetId: h.itemId, type: 'references', weight: 0.5 }))
  });
}
```
