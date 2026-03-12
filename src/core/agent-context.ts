import admin from 'firebase-admin';
import { Connection } from './connection.js';
import { Workspace } from './workspace.js';
import { AgentGitError } from './errors.js';
import { EmbeddingService } from './embedding.js';
import { LRUCache } from './lru-cache.js';

export interface AgentProfile {
  agentId: string;
  name: string;
  role: string;
  permissions: string[];
  memoryLayer?: string[];
  createdAt: admin.firestore.Timestamp;
  lastActive: admin.firestore.Timestamp;
}

export interface GraphEdge {
  targetId: string;
  type: 'supports' | 'contradicts' | 'blocks' | 'depends_on' | 'references';
  weight?: number; // 0.0 to 1.0 relevance scalar
}

export interface KnowledgeBaseItem {
  itemId: string;
  type: 'fact' | 'vector' | 'rule';
  content: string;
  tags: string[];                    
  edges: GraphEdge[];                // Outbound edges
  inboundEdges: GraphEdge[];         // Reverse index: edges pointing AT this node
  embedding?: number[];              // Vector embeddings (e.g., 1536d for OpenAI)
  confidence: number;                // 0.0–1.0 confidence score (default 1.0)
  hubScore: number;                 // Pre-calculated centrality (inbound + outbound edges)
  expiresAt?: admin.firestore.Timestamp; 
  metadata?: Record<string, any>;
  createdAt: admin.firestore.Timestamp;
}

export interface AgentBundle {
  profile: AgentProfile;
  taskContext?: TaskContext;
  activeTasks: TaskItem[];
  recentKnowledge: KnowledgeBaseItem[];
}

export interface TaskItem {
  taskId: string;
  agentId: string;
  status: 'pending' | 'active' | 'completed' | 'failed';
  description: string;
  complexity: number;            // Dynamic budget scaling factor (default 1.0)
  linkedKnowledgeIds?: string[];     // IDs of knowledge nodes explicitly relevant to this task
  result?: any;
  createdAt: admin.firestore.Timestamp;
  updatedAt: admin.firestore.Timestamp;
}

export interface TaskContext {
  task: TaskItem;
  resolvedGraph: KnowledgeBaseItem[]; // The multi-hop graph traversed from linkedKnowledgeIds
}

export interface TraversalFilter {
  edgeTypes?: GraphEdge['type'][];
  minWeight?: number;
  direction?: 'outbound' | 'inbound' | 'both';
}

export interface SubgraphResult {
  nodes: KnowledgeBaseItem[];
  edges: { sourceId: string; targetId: string; type: string; weight?: number }[];
}

// ─── Vector Math Utilities ───

function dotProduct(a: number[], b: number[]): number {
  let sum = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) sum += a[i]! * b[i]!;
  return sum;
}

function magnitude(v: number[]): number {
  let sum = 0;
  for (const x of v) sum += x * x;
  return Math.sqrt(sum);
}

function cosineSimilarity(a: number[], b: number[]): number {
  const magA = magnitude(a);
  const magB = magnitude(b);
  if (magA === 0 || magB === 0) return 0;
  return dotProduct(a, b) / (magA * magB);
}

/**
 * AgentContext provides access to the user-specific subcollections:
 * - agents/{agentId}
 * - knowledge_bases/{kbId}
 * - tasks/{taskId}
 */
export class AgentContext {
  private db: admin.firestore.Firestore;
  private embeddingService: EmbeddingService | null;
  private kbCache: LRUCache<string, KnowledgeBaseItem>;
  private workspace: Workspace;
  readonly userId: string;

  constructor(workspace: Workspace, embeddingService?: EmbeddingService) {
    this.workspace = workspace;
    this.db = (workspace as any).db || (workspace as any).connection?.getFirestore(); 
    // Handle cases where db is private or via connection
    if (!this.db) {
       // Fallback for safety if Workspace internal changed
       this.db = admin.firestore();
    }
    this.userId = workspace.userId;
    this.embeddingService = embeddingService || null;
    this.kbCache = new LRUCache<string, KnowledgeBaseItem>(1000);
  }

  /** Base path for the user silo */
  get basePath(): string {
    return `users/${this.userId}`;
  }

  // ─── AGENTS ───
  private get agentsCol() {
    return this.db.collection(`${this.basePath}/agents`);
  }

  async registerAgent(agentId: string, name: string, role: string, permissions: string[] = []): Promise<void> {
    const ref = this.agentsCol.doc(agentId);
    await ref.set({
      agentId,
      name,
      role,
      permissions,
      memoryLayer: [],
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      lastActive: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  }

  async getAgent(agentId: string): Promise<AgentProfile> {
    const doc = await this.agentsCol.doc(agentId).get();
    if (!doc.exists) {
      throw new AgentGitError(`Agent ${agentId} not found`, 'INVALID_USER_ID');
    }
    await doc.ref.update({ lastActive: admin.firestore.FieldValue.serverTimestamp() });
    return doc.data() as AgentProfile;
  }

  async appendMemoryLayer(agentId: string, memory: string): Promise<void> {
    const ref = this.agentsCol.doc(agentId);
    await ref.update({
      memoryLayer: admin.firestore.FieldValue.arrayUnion(memory),
      lastActive: admin.firestore.FieldValue.serverTimestamp()
    });
  }

  async listAgents(limit: number = 20): Promise<AgentProfile[]> {
    const snap = await this.agentsCol.orderBy('lastActive', 'desc').limit(limit).get();
    return snap.docs.map(doc => doc.data() as AgentProfile);
  }

  // ─── KNOWLEDGE BASES ───
  private get kbCol() {
    return this.db.collection(`${this.basePath}/knowledge_bases`);
  }

  async addKnowledge(
    kbId: string, 
    type: 'fact' | 'vector' | 'rule', 
    content: string, 
    options: { tags?: string[]; edges?: GraphEdge[]; embedding?: number[]; confidence?: number; expiresAt?: admin.firestore.Timestamp; metadata?: Record<string, any> } = {}
  ): Promise<string> {
    const kbRef = kbId === 'auto' ? this.kbCol.doc() : this.kbCol.doc(kbId);
    const edges = options.edges || [];

    // Auto-embed if no embedding provided and service is available
    let embedding = options.embedding || null;
    if (!embedding && this.embeddingService?.isAvailable() && content.trim()) {
      embedding = await this.embeddingService.embedText(content, 'RETRIEVAL_DOCUMENT');
    }
    
    const kbData = {
      itemId: kbRef.id,
      type,
      content,
      tags: options.tags || [],
      edges,
      inboundEdges: [],
      embedding,
      confidence: options.confidence ?? 1.0,
      hubScore: edges.length, // Initial score is just outbound count
      expiresAt: options.expiresAt || null,
      metadata: options.metadata || {},
      createdAt: admin.firestore.Timestamp.now()
    };
    
    // We use a concrete Timestamp in memory for immediate caching, 
    // but the DB write will use serverTimestamp for exact server ordering if preferred,
    // though Timestamp.now() is usually acceptable to avoid the type mismatch.
    await kbRef.set({
       ...kbData,
       createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    // Warm up the LRU cache
    this.kbCache.set(kbRef.id, kbData as unknown as KnowledgeBaseItem);

    // Build bidirectional index: write reverse edges on all targets
    await this._syncOutboundEdges(kbRef.id, edges);
    
    return kbRef.id;
  }

  /**
   * Partial update of a knowledge node. Reconciles bidirectional edge index.
   */
  async updateKnowledge(
    kbId: string,
    patch: { content?: string; tags?: string[]; edges?: GraphEdge[]; embedding?: number[]; confidence?: number; metadata?: Record<string, any> }
  ): Promise<void> {
    const doc = await this.kbCol.doc(kbId).get();
    if (!doc.exists) throw new AgentGitError(`KB Item ${kbId} not found`, 'FILE_NOT_FOUND');

    const existing = doc.data() as KnowledgeBaseItem;
    const updatePayload: Record<string, any> = {};

    if (patch.content !== undefined) updatePayload.content = patch.content;
    if (patch.tags !== undefined) updatePayload.tags = patch.tags;
    if (patch.embedding !== undefined) updatePayload.embedding = patch.embedding;
    if (patch.confidence !== undefined) updatePayload.confidence = patch.confidence;
    if (patch.metadata !== undefined) updatePayload.metadata = { ...existing.metadata, ...patch.metadata };

    // Auto-re-embed if content changed and no explicit embedding provided
    if (patch.content !== undefined && patch.embedding === undefined && this.embeddingService?.isAvailable()) {
      const newEmbedding = await this.embeddingService.embedText(patch.content, 'RETRIEVAL_DOCUMENT');
      if (newEmbedding) updatePayload.embedding = newEmbedding;
    }

    // If edges changed, reconcile the bidirectional index
    if (patch.edges !== undefined) {
      updatePayload.edges = patch.edges;
      // Remove old reverse entries, add new ones
      await this._removeOutboundEdges(kbId, existing.edges || []);
      await this._syncOutboundEdges(kbId, patch.edges);
    }

    await this.kbCol.doc(kbId).update(updatePayload);

    // Update the LRU cache if it is currently cached
    if (this.kbCache.has(kbId)) {
      const existingCache = this.kbCache.get(kbId)!;
      this.kbCache.set(kbId, { ...existingCache, ...updatePayload } as KnowledgeBaseItem);
    }
  }

  /**
   * Delete a knowledge node and clean up all bidirectional edge references.
   */
  async deleteKnowledge(kbId: string): Promise<void> {
    const doc = await this.kbCol.doc(kbId).get();
    if (!doc.exists) throw new AgentGitError(`KB Item ${kbId} not found`, 'FILE_NOT_FOUND');

    const existing = doc.data() as KnowledgeBaseItem;

    // Remove this node's outbound edges from targets' inboundEdges
    await this._removeOutboundEdges(kbId, existing.edges || []);

    // Remove this node from any other node that points AT it (clean inbound references)
    if (existing.inboundEdges && existing.inboundEdges.length > 0) {
      for (const inEdge of existing.inboundEdges) {
        try {
          const sourceDoc = await this.kbCol.doc(inEdge.targetId).get();
          if (sourceDoc.exists) {
            const sourceData = sourceDoc.data() as KnowledgeBaseItem;
            const cleanedEdges = (sourceData.edges || []).filter(e => e.targetId !== kbId);
            await this.kbCol.doc(inEdge.targetId).update({ edges: cleanedEdges });
          }
        } catch (e) {
          // Gracefully skip if source node already gone
        }
      }
    }

    await this.kbCol.doc(kbId).delete();
    this.kbCache.delete(kbId);
  }

  /**
   * Merge two knowledge nodes. Folds source into target:
   * - Unions tags
   * - Concatenates content with separator
   * - Re-points all edges from source to target
   * - Deletes source
   */
  async mergeKnowledge(sourceId: string, targetId: string): Promise<void> {
    const sourceDoc = await this.kbCol.doc(sourceId).get();
    const targetDoc = await this.kbCol.doc(targetId).get();
    if (!sourceDoc.exists) throw new AgentGitError(`Source KB ${sourceId} not found`, 'FILE_NOT_FOUND');
    if (!targetDoc.exists) throw new AgentGitError(`Target KB ${targetId} not found`, 'FILE_NOT_FOUND');

    const source = sourceDoc.data() as KnowledgeBaseItem;
    const target = targetDoc.data() as KnowledgeBaseItem;

    // Union tags
    const mergedTags = Array.from(new Set([...target.tags, ...source.tags]));

    // Concatenate content
    const mergedContent = `${target.content}\n---\n${source.content}`;

    // Merge edges: combine both, filter self-references and duplicates
    const mergedEdges = [...target.edges];
    for (const e of source.edges) {
      if (e.targetId !== targetId && !mergedEdges.some(m => m.targetId === e.targetId && m.type === e.type)) {
        mergedEdges.push(e);
      }
    }
    // Remove any edge pointing to the source (it's about to be deleted)
    const cleanedEdges = mergedEdges.filter(e => e.targetId !== sourceId);

    // Average confidence
    const mergedConfidence = (target.confidence + source.confidence) / 2;

    // Re-point any node that was pointing at source to now point at target
    if (source.inboundEdges && source.inboundEdges.length > 0) {
      for (const inEdge of source.inboundEdges) {
        if (inEdge.targetId === targetId) continue; // skip self
        try {
          const referrerDoc = await this.kbCol.doc(inEdge.targetId).get();
          if (referrerDoc.exists) {
            const referrerData = referrerDoc.data() as KnowledgeBaseItem;
            const updatedEdges = referrerData.edges.map(e =>
              e.targetId === sourceId ? { ...e, targetId } : e
            );
            await this.kbCol.doc(inEdge.targetId).update({ edges: updatedEdges });
          }
        } catch (e) { /* gracefully skip */ }
      }
    }

    // Update target with merged data
    await this._removeOutboundEdges(targetId, target.edges || []);
    await this.kbCol.doc(targetId).update({
      content: mergedContent,
      tags: mergedTags,
      edges: cleanedEdges,
      confidence: mergedConfidence,
      metadata: { ...target.metadata, ...source.metadata, mergedFrom: sourceId }
    });
    await this._syncOutboundEdges(targetId, cleanedEdges);

    // Update cache
    this.kbCache.delete(sourceId);
    if (this.kbCache.has(targetId)) {
      const existingCache = this.kbCache.get(targetId)!;
      this.kbCache.set(targetId, {
        ...existingCache,
        content: mergedContent,
        tags: mergedTags,
        edges: cleanedEdges,
        confidence: mergedConfidence,
        metadata: { ...target.metadata, ...source.metadata, mergedFrom: sourceId }
      });
    }

    // Delete source (this also cleans its outbound edges)
    await this._removeOutboundEdges(sourceId, source.edges || []);
    await this.kbCol.doc(sourceId).delete();
  }

  async getKnowledge(kbId: string): Promise<KnowledgeBaseItem> {
    const cached = this.kbCache.get(kbId);
    if (cached) return cached;

    const doc = await this.kbCol.doc(kbId).get();
    if (!doc.exists) throw new AgentGitError(`KB Item ${kbId} not found`, 'FILE_NOT_FOUND');
    
    const data = doc.data() as KnowledgeBaseItem;
    this.kbCache.set(kbId, data);
    return data;
  }

  getCacheStats() {
    return {
      hits: this.kbCache.hits,
      misses: this.kbCache.misses,
      size: this.kbCache.size
    };
  }

  // ─── BIDIRECTIONAL EDGE MANAGEMENT ───

  /**
   * Write reverse index entries: for each outbound edge A→B, add an inboundEdge on B pointing back to A.
   */
  private async _syncOutboundEdges(sourceId: string, edges: GraphEdge[]): Promise<void> {
    if (edges.length === 0) return;
    const batch = this.db.batch();
    
    // We need to fetch exists check for hubScore increment safety, 
    // but in a high-throughput system we might assume existence or use a safer increment.
    // For now, let's keep it atomic via batch.
    for (const edge of edges) {
      const targetRef = this.kbCol.doc(edge.targetId);
      batch.update(targetRef, {
        inboundEdges: admin.firestore.FieldValue.arrayUnion({
          targetId: sourceId,
          type: edge.type,
          weight: edge.weight ?? 1.0
        }),
        hubScore: admin.firestore.FieldValue.increment(1)
      });
    }
    
    try {
      await batch.commit();
    } catch (e) {
      // Some target nodes might not exist; Firestore batch fails entirely if one fails.
      // High-throughput fallback: process individually if batch fails.
      console.warn('Edge batch sync failed, falling back to individual updates.');
      for (const edge of edges) {
        try {
          await this.kbCol.doc(edge.targetId).update({
            inboundEdges: admin.firestore.FieldValue.arrayUnion({
              targetId: sourceId,
              type: edge.type,
              weight: edge.weight ?? 1.0
            }),
            hubScore: admin.firestore.FieldValue.increment(1)
          });
        } catch (inner) { /* ignore */ }
      }
    }
  }

  /**
   * Remove reverse index entries when outbound edges are deleted or changed.
   */
  private async _removeOutboundEdges(sourceId: string, edges: GraphEdge[]): Promise<void> {
    if (edges.length === 0) return;
    const batch = this.db.batch();

    for (const edge of edges) {
      const targetRef = this.kbCol.doc(edge.targetId);
      batch.update(targetRef, {
        inboundEdges: admin.firestore.FieldValue.arrayRemove({
          targetId: sourceId,
          type: edge.type,
          weight: edge.weight ?? 1.0
        }),
        hubScore: admin.firestore.FieldValue.increment(-1)
      });
    }

    try {
      await batch.commit();
    } catch (e) {
      console.warn('Edge batch removal failed, falling back to individual updates.');
      for (const edge of edges) {
        try {
          await this.kbCol.doc(edge.targetId).update({
            inboundEdges: admin.firestore.FieldValue.arrayRemove({
              targetId: sourceId,
              type: edge.type,
              weight: edge.weight ?? 1.0
            }),
            hubScore: admin.firestore.FieldValue.increment(-1)
          });
        } catch (inner) { /* ignore */ }
      }
    }
  }

  // ─── GRAPH TRAVERSAL (Enhanced) ───

  /**
   * Deep multi-hop graph traversal with directional and filter support.
   * Optimized with batched reads to minimize Firestore round-trips.
   */
  async traverseGraph(startId: string, maxDepth: number = 2, filter?: TraversalFilter): Promise<KnowledgeBaseItem[]> {
    const visited = new Set<string>();
    const results: KnowledgeBaseItem[] = [];
    const direction = filter?.direction || 'outbound';
    
    let currentLevelIds = [startId];
    for (let depth = 0; depth <= maxDepth; depth++) {
      const nextLevelIds = new Set<string>();
      const idsToFetch = currentLevelIds.filter(id => !visited.has(id));
      
      if (idsToFetch.length === 0) break;

      // PRE-FETCH OPTIMIZATION (LRU CACHE AWARE): 
      // First, attempt to grab as many from LRU cache to reduce Firestore reads.
      const cachedNodes = new Map<string, KnowledgeBaseItem>();
      const missingIds: string[] = [];
      for (const id of idsToFetch) {
        const cached = this.kbCache.get(id);
        if (cached) cachedNodes.set(id, cached);
        else missingIds.push(id);
      }

      // Pre-fetch the missing IDs from Firestore
      const snaps = missingIds.length > 0 ? await this.db.getAll(...missingIds.map(id => this.kbCol.doc(id))) : [];

      // Combine cached and freshly fetched data
      for (const id of idsToFetch) {
        let data: KnowledgeBaseItem;
        if (cachedNodes.has(id)) {
           data = cachedNodes.get(id)!;
        } else {
           const snap = snaps.find(s => s.id === id);
           if (!snap || !snap.exists) continue;
           data = snap.data() as KnowledgeBaseItem;
           this.kbCache.set(id, data);
        }

        visited.add(data.itemId);
        results.push(data);

        if (depth < maxDepth) {
          let edgesToFollow: GraphEdge[] = [];
          if (direction === 'outbound' || direction === 'both') {
            edgesToFollow = [...(data.edges || [])];
          }
          if (direction === 'inbound' || direction === 'both') {
            edgesToFollow = [...edgesToFollow, ...(data.inboundEdges || [])];
          }

          if (filter?.edgeTypes && filter.edgeTypes.length > 0) {
            edgesToFollow = edgesToFollow.filter(e => filter.edgeTypes!.includes(e.type));
          }
          if (filter?.minWeight !== undefined) {
            edgesToFollow = edgesToFollow.filter(e => (e.weight ?? 1.0) >= filter.minWeight!);
          }

          edgesToFollow.forEach(e => {
            if (!visited.has(e.targetId)) nextLevelIds.add(e.targetId);
          });
        }
      }
      currentLevelIds = Array.from(nextLevelIds);
    }
    
    return results;
  }

  // ─── GRAPH ANALYTICS ───

  /**
   * Degree centrality: count of inbound + outbound edges.
   * Higher score = more connected "hub" node.
   */
  async getNodeCentrality(kbId: string): Promise<{ kbId: string; inbound: number; outbound: number; totalDegree: number }> {
    const node = await this.getKnowledge(kbId);
    const inbound = (node.inboundEdges || []).length;
    const outbound = (node.edges || []).length;
    return { kbId, inbound, outbound, totalDegree: inbound + outbound };
  }

  /**
   * Global hub detection: finds top N nodes with highest total degree across the graph.
   * Optimized with pre-computed hubScore for O(1) query performance.
   */
  async getGlobalCentrality(limit: number = 10): Promise<{ kbId: string; score: number }[]> {
    const snapshot = await this.kbCol.orderBy('hubScore', 'desc').limit(limit).get();
    return snapshot.docs.map(doc => ({
      kbId: doc.id,
      score: (doc.data() as KnowledgeBaseItem).hubScore || 0
    }));
  }

  /**
   * Extract a self-contained subgraph from a root node, suitable for serialization / LLM context injection.
   */
  async extractSubgraph(rootId: string, maxDepth: number = 2, filter?: TraversalFilter): Promise<SubgraphResult> {
    const nodes = await this.traverseGraph(rootId, maxDepth, filter);
    const nodeIds = new Set(nodes.map(n => n.itemId));
    const edges: SubgraphResult['edges'] = [];

    for (const node of nodes) {
      for (const e of (node.edges || [])) {
        if (nodeIds.has(e.targetId)) {
          edges.push({ sourceId: node.itemId, targetId: e.targetId, type: e.type, weight: e.weight ?? 1.0 });
        }
      }
    }

    return { nodes, edges };
  }

  // ─── CONFIDENCE DECAY ───

  /**
   * Batch decay: multiply confidence by `factor` on all nodes older than `olderThan` date.
   * E.g., decayConfidence(0.9, new Date('2024-01-01')) reduces confidence by 10% for old nodes.
   */
  async decayConfidence(factor: number, olderThan: Date): Promise<{ decayedCount: number }> {
    if (factor < 0 || factor > 1) throw new AgentGitError('Decay factor must be between 0.0 and 1.0', 'INVALID_ARGUMENT');

    const threshold = admin.firestore.Timestamp.fromDate(olderThan);
    const snapshot = await this.kbCol
      .where('createdAt', '<', threshold)
      .get();

    let decayedCount = 0;
    const CHUNK_SIZE = 400;
    let batch = this.db.batch();
    let opsCount = 0;

    for (const doc of snapshot.docs) {
      const data = doc.data() as KnowledgeBaseItem;
      const currentConfidence = data.confidence ?? 1.0;
      const newConfidence = Math.max(0, currentConfidence * factor);

      batch.update(doc.ref, { confidence: newConfidence });
      decayedCount++;
      opsCount++;

      if (opsCount >= CHUNK_SIZE) {
        await batch.commit();
        batch = this.db.batch();
        opsCount = 0;
      }
    }

    if (opsCount > 0) await batch.commit();
    return { decayedCount };
  }

  // ─── BATCH RE-EMBEDDING ───

  /**
   * Re-embed all knowledge nodes using the configured EmbeddingService.
   * Useful for migration when upgrading embedding models.
   */
  async reembedAll(): Promise<{ embeddedCount: number; skippedCount: number }> {
    if (!this.embeddingService?.isAvailable()) {
      throw new AgentGitError('EmbeddingService is not available (no API key configured)', 'INVALID_ARGUMENT');
    }

    const snapshot = await this.kbCol.get();
    let embeddedCount = 0;
    let skippedCount = 0;

    // Process in chunks to avoid overwhelming the API
    const BATCH_SIZE = 10;
    const docs = snapshot.docs;

    for (let i = 0; i < docs.length; i += BATCH_SIZE) {
      const chunk = docs.slice(i, i + BATCH_SIZE);
      const texts = chunk.map(d => (d.data() as KnowledgeBaseItem).content);
      const embeddings = await this.embeddingService.embedBatch(texts, 'RETRIEVAL_DOCUMENT');

      const writeBatch = this.db.batch();
      for (let j = 0; j < chunk.length; j++) {
        const embedding = embeddings[j];
        if (embedding) {
          writeBatch.update(chunk[j]!.ref, { embedding });
          embeddedCount++;
        } else {
          skippedCount++;
        }
      }
      await writeBatch.commit();
    }

    return { embeddedCount, skippedCount };
  }

  // ─── SEARCH (Enhanced with Cosine Similarity) ───

  /**
   * Search knowledge graph nodes.
   * Auto-embeds query if EmbeddingService is available and no queryEmbedding provided.
   * When embeddings are present, ranks by cosine similarity. Otherwise falls back to substring matching.
   * If augmentWithGraph is enabled, includes 1-hop neighbors of the top results.
   */
  async searchKnowledge(
    query: string, 
    tags?: string[], 
    limit: number = 20,
    queryEmbedding?: number[],
    options: { augmentWithGraph?: boolean } = {}
  ): Promise<KnowledgeBaseItem[]> {
    let q: admin.firestore.Query = this.kbCol;
    
    // Only take un-expired documents
    q = q.where('expiresAt', '==', null);

    if (tags && tags.length > 0) {
      q = q.where('tags', 'array-contains-any', tags);
    } else {
      // Scale-friendly: If no tags, limit the initial scan to higher confidence/recent items
      q = q.orderBy('confidence', 'desc').limit(200);
    }

    const snap = await q.get();
    let candidates = snap.docs.map(d => d.data() as KnowledgeBaseItem);

    // Auto-embed query if service available and no explicit embedding provided
    if (!queryEmbedding && query.trim() && this.embeddingService?.isAvailable()) {
      queryEmbedding = await this.embeddingService.embedText(query, 'RETRIEVAL_QUERY') || undefined;
    }

    let results: KnowledgeBaseItem[] = [];

    // If vector search is available, rank by cosine similarity
    if (queryEmbedding && queryEmbedding.length > 0) {
      const scored = candidates
        .filter(c => c.embedding && c.embedding.length > 0)
        .map(c => ({
          item: c,
          similarity: cosineSimilarity(queryEmbedding!, c.embedding!)
        }))
        .sort((a, b) => b.similarity - a.similarity);

      // Include items without embeddings at the end (substring fallback)
      const withoutEmbeddings = candidates.filter(c => !c.embedding || c.embedding.length === 0);
      
      if (query && query.trim()) {
        const qLower = query.toLowerCase();
        const filtered = withoutEmbeddings.filter(c => c.content.toLowerCase().includes(qLower));
        results = [...scored.map(s => s.item), ...filtered];
      } else {
        results = [...scored.map(s => s.item), ...withoutEmbeddings];
      }
    } else {
      // Fallback: substring match
      if (query && query.trim()) {
        const qLower = query.toLowerCase();
        candidates = candidates.filter(c => c.content.toLowerCase().includes(qLower));
      }
      results = candidates;
    }

    let finalResults = results.slice(0, limit);

    // GRAPH AUGMENTATION: Include 1-hop neighbors if requested
    if (options.augmentWithGraph && finalResults.length > 0) {
      const neighborIds = new Set<string>();
      for (const item of finalResults) {
        (item.edges || []).forEach(e => neighborIds.add(e.targetId));
        (item.inboundEdges || []).forEach(e => neighborIds.add(e.targetId));
      }
      
      // Filter out IDs already in finalResults
      const existingIds = new Set(finalResults.map(r => r.itemId));
      const idsToFetch = Array.from(neighborIds).filter(id => !existingIds.has(id));

      if (idsToFetch.length > 0) {
        // Fetch neighbors (up to 20 to avoid bloating context too much)
        const neighborNodes = await this.traverseGraph(finalResults[0]!.itemId, 1, { direction: 'both' });
        for (const node of neighborNodes) {
          if (!existingIds.has(node.itemId)) {
             finalResults.push(node);
             existingIds.add(node.itemId);
             if (finalResults.length >= limit + 20) break; // Hard cap on augmentation
          }
        }
      }
    }

    for (const res of finalResults) {
      if (!this.kbCache.has(res.itemId)) {
        this.kbCache.set(res.itemId, res);
      }
    }

    return finalResults.slice(0, limit + 20); // Return results + neighbors
  }

  /**
   * Fetches the "Shared Rulebook" for the swarm from the workspace.
   */
  async getWorkspaceSharedMemory(): Promise<string[]> {
    const wsDoc = await this.db.doc(this.workspace.workspacePath).get();
    if (!wsDoc.exists) return [];
    return (wsDoc.data() as any).sharedMemoryLayer || [];
  }

  /**
   * Appends a global rule or guideline to the swarm-wide shared memory layer.
   */
  async appendSharedMemory(memory: string): Promise<void> {
    await this.db.doc(this.workspace.workspacePath).update({
      sharedMemoryLayer: admin.firestore.FieldValue.arrayUnion(memory)
    });
  }

  /** 
   * Fetch holistic intelligence bundle allowing an agent an immediate,
   * single-read capability to establish its cognitive state.
   */
  async getAgentBundle(agentId: string): Promise<AgentBundle> {
    const profile = await this.getAgent(agentId);
    
    // Grab all active/pending tasks for this specific agent
    const tasksSnap = await this.tasksCol
      .where('agentId', '==', agentId)
      .where('status', 'in', ['pending', 'active'])
      .get();
    const activeTasks = tasksSnap.docs.map(d => d.data() as TaskItem);

    // Pull domains/tags relevant to the agent's permissions or general system status
    const recentKBSnap = await this.kbCol
      .where('expiresAt', '==', null)
      .orderBy('createdAt', 'desc')
      .limit(10)
      .get();
    
    const recentKnowledge = recentKBSnap.docs.map(d => d.data() as KnowledgeBaseItem);

    return { profile, activeTasks, recentKnowledge };
  }

  async queryKnowledge(type: 'fact' | 'vector' | 'rule', limit: number = 10): Promise<KnowledgeBaseItem[]> {
    const snapshot = await this.kbCol.where('type', '==', type).limit(limit).get();
    return snapshot.docs.map(doc => doc.data() as KnowledgeBaseItem);
  }

  /** 
   * Pre-fetches a task and automatically traverses the knowledge graph 
   * starting from the task's explicitly linked knowledge requirements.
   */
  async getTaskContext(taskId: string): Promise<TaskContext> {
    const task = await this.getTask(taskId);
    let resolvedGraph: KnowledgeBaseItem[] = [];

    if (task.linkedKnowledgeIds && task.linkedKnowledgeIds.length > 0) {
      // Traverse graph starting from all linked points simultaneously (max depth 2 for sanity)
      const graphPromises = task.linkedKnowledgeIds.map(kbId => this.traverseGraph(kbId, 2));
      const nestedResults = await Promise.all(graphPromises);
      
      // Deduplicate the graph resolution
      const seen = new Set<string>();
      for (const results of nestedResults) {
        for (const item of results) {
          if (!seen.has(item.itemId)) {
            seen.add(item.itemId);
            resolvedGraph.push(item);
          }
        }
      }
    }

    return { task, resolvedGraph };
  }

  // ─── TASKS ───
  private get tasksCol() {
    return this.db.collection(`${this.basePath}/tasks`);
  }

  async spawnTask(taskId: string, agentId: string, description: string, complexity: number = 1.0, linkedKnowledgeIds?: string[]): Promise<void> {
    const ref = this.tasksCol.doc(taskId);
    await ref.set({
      taskId,
      agentId,
      status: 'pending',
      description,
      complexity,
      linkedKnowledgeIds: linkedKnowledgeIds || [],
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
  }

  async updateTaskStatus(taskId: string, status: 'pending' | 'active' | 'completed' | 'failed', result?: any): Promise<void> {
    const ref = this.tasksCol.doc(taskId);
    const updatePayload: any = {
      status,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };
    if (result !== undefined) {
      updatePayload.result = result;
    }
    await ref.update(updatePayload);
  }

  async getTask(taskId: string): Promise<TaskItem> {
    const doc = await this.tasksCol.doc(taskId).get();
    if (!doc.exists) throw new AgentGitError(`Task ${taskId} not found`, 'FILE_NOT_FOUND');
    return doc.data() as TaskItem;
  }

  async listRecentTasks(limit: number = 20): Promise<TaskItem[]> {
    const snap = await this.tasksCol.orderBy('createdAt', 'desc').limit(limit).get();
    return snap.docs.map(doc => doc.data() as TaskItem);
  }

  async listAllKnowledge(limit: number = 100): Promise<KnowledgeBaseItem[]> {
    const snap = await this.kbCol.orderBy('createdAt', 'desc').limit(limit).get();
    return snap.docs.map(doc => doc.data() as KnowledgeBaseItem);
  }
}
