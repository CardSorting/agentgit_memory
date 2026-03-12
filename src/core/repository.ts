import { Connection } from './connection.js';
import { AgentGitError, PathSanitizer } from './errors.js';
import { FileTree } from './file-tree.js';
import type { FileEntry } from './file-tree.js';
import { executor } from './executor.js';
import { EnvironmentTracker, telemetryQueue } from './tracker.js';
import { TaskMutex } from './mutex.js';
import { LRUCache } from './lru-cache.js';
import admin from 'firebase-admin';
import * as crypto from 'node:crypto';

// ─── Interfaces ───

export interface Usage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cacheWriteTokens?: number;
  cacheReadTokens?: number;
  totalCost?: number;
  timeToFirstTokenMs?: number;
  durationMs?: number;
  provider?: string;
  modelId?: string;
  pricingTier?: 'tier-high' | 'tier-medium' | 'tier-low' | 'default';
}

export interface MemoryNode {
  id: string;
  parentId: string | null;
  data: any;
  message: string;
  timestamp: admin.firestore.Timestamp;
  author: string;
  type: 'snapshot' | 'summary' | 'diff';
  tree?: Record<string, string> | undefined; // Full snapshot (legacy or resolved)
  changes?: Record<string, string> | undefined; // Only changes (for 'diff' type)
  usage?: Usage | undefined;
  metadata?: {
    treeHash?: string;
    isHierarchical?: boolean;
    taskId?: string;
    decisionIds?: string[];
    environment?: any;
    [key: string]: any;
  } | undefined;
}

export interface Branch {
  name: string;
  head: string;
  createdAt: admin.firestore.Timestamp;
}

export interface DiffResult {
  added: string[];
  removed: string[];
  modified: string[];
  unchanged: string[];
}

export interface StatusResult {
  branch: string;
  headNodeId: string | null;
  headMessage: string | null;
  headAuthor: string | null;
  fileCount: number;
  files: string[];
  commitCount: number;
}

export interface BlameEntry {
  path: string;
  lastAuthor: string;
  lastMessage: string;
  lastNodeId: string;
  lastTimestamp: admin.firestore.Timestamp;
}

export interface StashEntry {
  id: string;
  branch: string;
  label: string;
}

export interface RefLogEntry {
  id: string;
  ref: string;
  oldHead: string | null;
  newHead: string;
  author: string;
  message: string;
  timestamp: admin.firestore.Timestamp;
  operation: 'commit' | 'reset' | 'merge' | 'rebase' | 'cherry-pick' | 'revert' | 'stash-pop';
}

export interface LogOptions {
  author?: string;
  messageRegex?: string;
  since?: Date;
  until?: Date;
  limit?: number;
  taskId?: string;
}

export interface ConflictResult {
  hasConflicts: boolean;
  conflicts: string[];
  mergedTree: Record<string, string>;
}

export interface TreeEntry {
  type: 'blob' | 'tree' | 'subrepo';
  hash: string;
}

export interface TreeSnapshot {
  id: string;
  entries: Record<string, TreeEntry>;
}

export interface PatchData {
  baseNodeId: string;
  targetNodeId: string;
  nodes: MemoryNode[];
  files: Record<string, any>;
}

// ─── Repository ───

export class Repository {
  private db: admin.firestore.Firestore;
  private basePath: string;
  private taskId?: string;

  private nodeCache = new LRUCache<string, MemoryNode>(1000);
  private refCache = new LRUCache<string, string>(100);
  private fileCache = new LRUCache<string, FileEntry>(500);
  private rawTreeCache = new LRUCache<string, TreeSnapshot>(1000);

  constructor(dbOrConnection: admin.firestore.Firestore | Connection, basePathOrRepoId: string) {
    if (dbOrConnection instanceof Connection) {
      this.db = dbOrConnection.getFirestore();
      this.basePath = `repos/${basePathOrRepoId}`;
    } else {
      this.db = dbOrConnection;
      this.basePath = basePathOrRepoId;
    }
  }

  private get branchesCol() { return this.db.collection(`${this.basePath}/branches`); }
  private get nodesCol() { return this.db.collection(`${this.basePath}/nodes`); }
  private get tagsCol() { return this.db.collection(`${this.basePath}/tags`); }
  private get filesCol() { return this.db.collection(`${this.basePath}/files`); }
  private get globalFilesCol() { return this.db.collection('_shared/files'); }
  private get treesCol() { return this.db.collection(`${this.basePath}/trees`); }
  private get stashesCol() { return this.db.collection(`${this.basePath}/stashes`); }
  private get refLogCol() { return this.db.collection(`${this.basePath}/reflog`); }

  public getGlobalFilesCol() { return this.globalFilesCol; }

  files(): FileTree { return new FileTree(this.db, this); }
  getBasePath(): string { return this.basePath; }
  getDb(): admin.firestore.Firestore { return this.db; }
  getTreesCol() { return this.treesCol; }
  getFileCache() { return this.fileCache; }

  setTaskId(taskId: string): void {
    this.taskId = taskId;
  }

  private async recordRefLog(ref: string, oldHead: string | null, newHead: string, author: string, operation: RefLogEntry['operation'], message: string): Promise<void> {
    const logRef = this.refLogCol.doc();
    const entry: RefLogEntry = {
      id: logRef.id, ref, oldHead, newHead, author, message,
      timestamp: admin.firestore.Timestamp.now(), operation
    };
    await logRef.set(entry);
    console.log(`[AgentGit][RefLog] ${operation.toUpperCase()} on '${ref}': ${message} (${newHead.substring(0, 7)})`);
  }

  // ─── Ref Resolution ───

  async resolveRef(ref: string): Promise<string> {
    const cached = this.refCache.get(ref);
    if (cached) return cached;

    let targetId: string | null = null;
    const branchDoc = await this.branchesCol.doc(ref).get();
    if (branchDoc.exists) targetId = branchDoc.data()!.head;
    else {
      const tagDoc = await this.tagsCol.doc(ref).get();
      if (tagDoc.exists) targetId = tagDoc.data()!.head;
      else {
        const nodeDoc = await this.nodesCol.doc(ref).get();
        if (nodeDoc.exists) targetId = ref;
      }
    }

    if (!targetId) throw new AgentGitError(`Ref '${ref}' not found`, 'REF_NOT_FOUND');
    this.refCache.set(ref, targetId);
    return targetId;
  }

  private async getNode(nodeId: string): Promise<MemoryNode> {
    const cached = this.nodeCache.get(nodeId);
    if (cached) return cached;

    const doc = await this.nodesCol.doc(nodeId).get();
    if (!doc.exists) throw new AgentGitError(`Node '${nodeId}' not found`, 'NODE_NOT_FOUND');
    const data = doc.data() as MemoryNode;
    this.nodeCache.set(nodeId, data);
    return data;
  }

  /**
   * Bulk fetch nodes in a single round-trip.
   */
  async bulkGetNodes(nodeIds: string[]): Promise<MemoryNode[]> {
    if (nodeIds.length === 0) return [];
    
    const results: MemoryNode[] = [];
    const missingIds: string[] = [];
    
    for (const id of nodeIds) {
      const cached = this.nodeCache.get(id);
      if (cached) results.push(cached);
      else missingIds.push(id);
    }
    
    if (missingIds.length > 0) {
      const refs = missingIds.map(id => this.nodesCol.doc(id));
      const snaps = await this.db.getAll(...refs);
      for (const snap of snaps) {
        if (snap.exists) {
           const data = snap.data() as MemoryNode;
           this.nodeCache.set(snap.id, data);
           results.push(data);
        }
      }
    }
    
    // Sort results by original requested order
    const nodeMap = new Map(results.map(n => [n.id, n]));
    return nodeIds.map(id => nodeMap.get(id)).filter(Boolean) as MemoryNode[];
  }

  // ─── Branch Operations ───

  async createBranch(name: string, fromBranchOrNode?: string, options: { isEphemeral?: boolean } = {}): Promise<void> {
    let headNodeId = '';
    if (fromBranchOrNode) {
      headNodeId = await this.resolveRef(fromBranchOrNode);
    }
    await this.branchesCol.doc(name).set({
      name, head: headNodeId,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      isEphemeral: !!options.isEphemeral
    });
    if (headNodeId) {
      this.refCache.set(name, headNodeId);
    }
  }

  async listBranches(options: { limit?: number; startAfter?: string } = {}): Promise<string[]> {
    let query: admin.firestore.Query = this.branchesCol;
    if (options.limit) query = query.limit(options.limit);
    if (options.startAfter) {
      const doc = await this.branchesCol.doc(options.startAfter).get();
      if (doc.exists) query = query.startAfter(doc);
    }
    const snapshot = await query.get();
    return snapshot.docs.map((doc: admin.firestore.QueryDocumentSnapshot) => doc.id);
  }

  async deleteBranch(name: string): Promise<void> {
    if (name === 'main' || name === 'master') {
      throw new AgentGitError('Cannot delete protected branch', 'PROTECTED_BRANCH');
    }
    await this.branchesCol.doc(name).delete();
    this.refCache.delete(name);
  }

  // ─── Commit (Transactional) ───

  async commit(
    branchName: string, data: any, author: string, message: string = '',
    options: { type?: 'snapshot' | 'summary' | 'diff'; usage?: Usage; metadata?: Record<string, any>; decisionIds?: string[] } = {}
  ): Promise<string> {
    return executor.execute(`commit:${branchName}`, async () => {
      return TaskMutex.runExclusive(`branch:${this.basePath}:${branchName}`, async () => {
        const branchRef = this.branchesCol.doc(branchName);
        const nodeRef = this.nodesCol.doc();
        const nodeId = nodeRef.id;

        await this.db.runTransaction(async (transaction) => {
          await this.commitInTransaction(transaction, branchName, nodeId, data, author, message, options);
        });

        // Fire-and-forget: enqueue telemetry + reflog + hooks as background tasks
        this.enqueuePostCommitWork(branchName, nodeId, author, message, data, options);

        return nodeId;
      });
    });
  }

  /**
   * Offloads side-effects from the hot-path so commit returns near-instantly.
   * Catches all errors internally so the backend doesn't crash on unhandled rejections.
   */
  private enqueuePostCommitWork(
    branchName: string,
    nodeId: string,
    author: string,
    message: string,
    data: any,
    options: { usage?: Usage } = {}
  ) {
    // 1. Offload Telemetry to memory queue (batched flush later)
    if (options.usage) {
      const usagePayload: any = {
        promptTokens: options.usage.promptTokens,
        completionTokens: options.usage.completionTokens
      };
      if (options.usage.modelId !== undefined) {
        usagePayload.modelId = options.usage.modelId;
      }
      const payload: any = {
        agentId: author,
        usage: usagePayload
      };
      if (this.taskId !== undefined) {
        payload.taskId = this.taskId;
      }
      telemetryQueue.enqueue(this.db, this.basePath, payload);
    }

    // 2. Background Reflog & Hooks
    Promise.allSettled([
      this.recordRefLog(branchName, null, nodeId, author, 'commit', message),
      this.triggerHook('post-commit', { branchName, nodeId, author, message, data })
    ]).catch(err => {
      console.error(`[AgentGit] Background post-commit processing failed for ${nodeId}:`, err);
    });
  }

  /**
   * Internal logic for committing within an existing transaction.
   * This allows external components (like FileTree) to batch file writes and commits together.
   */
  public async commitInTransaction(
    transaction: admin.firestore.Transaction,
    branchName: string,
    nodeId: string,
    data: any,
    author: string,
    message: string = '',
    options: { type?: 'snapshot' | 'summary' | 'diff'; usage?: Usage; metadata?: Record<string, any>; decisionIds?: string[] } = {}
  ): Promise<void> {
    const branchRef = this.branchesCol.doc(branchName);
    const nodeRef = this.nodesCol.doc(nodeId);

    const branchDoc = await transaction.get(branchRef);
    if (!branchDoc.exists) {
      throw new AgentGitError(`Branch ${branchName} not found.`, 'BRANCH_NOT_FOUND');
    }
    const parentId = branchDoc.data()?.head || null;

    // Budget Guardrail
    if (this.taskId && await EnvironmentTracker.isOverBudget(this.db, this.basePath, this.taskId)) {
      throw new AgentGitError(`Task ${this.taskId} has exceeded its budget quota.`, 'BUDGET_EXCEEDED');
    }

    const usage = options.usage ? {
      ...options.usage,
      totalCost: options.usage.totalCost || EnvironmentTracker.estimateCost(options.usage)
    } : undefined;

    const newNode: MemoryNode = {
      id: nodeId, parentId, data, message, author,
      timestamp: admin.firestore.Timestamp.now(),
      type: options.type || 'snapshot',
      usage,
      metadata: {
        ...options.metadata,
        decisionIds: options.decisionIds || [],
        environment: EnvironmentTracker.capture(),
        ...(this.taskId ? { taskId: this.taskId } : {})
      },
    };
    transaction.set(nodeRef, newNode);
    transaction.update(branchRef, { head: nodeId });
    
    // Memory Cache invalidation/warming
    this.nodeCache.set(nodeId, newNode);
    this.refCache.set(branchName, nodeId);
  }

  /**
   * Generates a new node ID without committing.
   */
  public generateNodeId(): string {
    return this.nodesCol.doc().id;
  }

  // ─── Checkout ───

  async checkout(branchOrRef: string): Promise<MemoryNode | null> {
    try {
      const nodeId = await this.resolveRef(branchOrRef);
      const node = await this.getNode(nodeId);
      
      // Resolve full tree if this is a diff or hierarchical node
      if (!node.tree || node.metadata?.isHierarchical) {
        console.log(`[AgentGit][Repo] Resolving tree for node ${nodeId.substring(0,7)} (${node.metadata?.isHierarchical ? 'Merkle' : 'Flat'})`);
        node.tree = await this.resolveTree(node);
      }
      return node;
    } catch (e) {
      if (e instanceof AgentGitError && e.code === 'REF_NOT_FOUND') return null;
      throw e;
    }
  }

  private treeCache = new LRUCache<string, Record<string, string>>(512);

  /**
   * Exposes tree cache statistics for observability
   */
  getTreeCacheStats() {
    return {
      size: this.treeCache.size,
      hits: this.treeCache.hits,
      misses: this.treeCache.misses
    };
  }

  /**
   * Force clear the tree cache
   */
  clearTreeCache() {
    this.treeCache.clear();
  }

  /**
   * Deterministic hash for a tree snapshot.
   */
  private treeHash(entries: Record<string, TreeEntry>): string {
    const sortedKeys = Object.keys(entries).sort();
    const hash = crypto.createHash('sha256');
    for (const key of sortedKeys) {
      const entry = entries[key]!;
      hash.update(`${key}:${entry.type}:${entry.hash}`);
    }
    return hash.digest('hex');
  }

  /**
   * Writes a tree snapshot to the CAS trees collection.
   */
  public async writeTree(transaction: admin.firestore.Transaction, entries: Record<string, TreeEntry>): Promise<string> {
    const hash = this.treeHash(entries);
    const docRef = this.treesCol.doc(hash);
    const snap = await transaction.get(docRef);
    const snapshotObj = { id: hash, entries };
    if (!snap.exists) {
      transaction.set(docRef, snapshotObj);
    }
    // Pre-warm the cache so the next read is instant
    this.rawTreeCache.set(hash, snapshotObj);
    return hash;
  }

  /**
   * Writes a tree snapshot to the CAS trees collection outside of a transaction.
   * Useful for operations that don't need transactional integrity for tree writes.
   */
  public async writeTreeIsolated(entries: Record<string, TreeEntry>): Promise<string> {
    const hash = this.treeHash(entries);
    const docRef = this.treesCol.doc(hash);
    const snapshotObj = { id: hash, entries };
    // Check existence to avoid unnecessary writes
    const snap = await docRef.get();
    if (!snap.exists) {
      await docRef.set(snapshotObj);
    }
    this.rawTreeCache.set(hash, snapshotObj);
    return hash;
  }

  /**
   * Reads a tree snapshot by hash.
   */
  public async readTree(hash: string): Promise<TreeSnapshot> {
    const cached = this.rawTreeCache.get(hash);
    if (cached) return cached;

    const doc = await this.treesCol.doc(hash).get();
    if (!doc.exists) throw new AgentGitError(`Tree ${hash} not found`, 'TREE_NOT_FOUND');
    const data = doc.data() as TreeSnapshot;
    this.rawTreeCache.set(hash, data);
    return data;
  }

  /**
   * Non-transactional tree resolver for traversal.
   */
  public async getTree(hash: string): Promise<Record<string, TreeEntry>> {
    const snap = await this.readTree(hash);
    return snap.entries;
  }

  /**
   * Recursively resolves the full tree for a diff-based node.
   * Now updated to support Hierarchical Merkle Trees.
   */
  public async resolveTree(node: MemoryNode): Promise<Record<string, string>> {
    const cached = this.treeCache.get(node.id);
    if (cached) return cached;

    // If it's a legacy flat tree, return it
    if (node.tree && !node.metadata?.isHierarchical) {
      this.treeCache.set(node.id, node.tree);
      return node.tree;
    }

    // Resolve hierarchical tree to flat map for backward compatibility with existing LLM tools
    if (node.metadata?.treeHash) {
      const flatTree: Record<string, string> = {};
      await this.flattenTree(node.metadata.treeHash, '', flatTree);
      this.treeCache.set(node.id, flatTree);
      return flatTree;
    }

    if (!node.parentId) return node.changes || {};

    const parent = await this.checkout(node.parentId);
    const parentTree = parent?.tree || {};
    const resolved = { ...parentTree, ...node.changes };

    this.treeCache.set(node.id, resolved);
    return resolved;
  }

  private async flattenTree(hash: string, prefix: string, result: Record<string, string>): Promise<void> {
    const entries = await this.getTree(hash);
    
    // Parallelize subtree traversals
    await Promise.all(Object.entries(entries).map(async ([name, entry]) => {
      const key = prefix ? `${prefix}/${name}` : name;
      if (entry.type === 'blob') {
        result[key] = entry.hash;
      } else if (entry.type === 'tree') {
        await this.flattenTree(entry.hash, key, result);
      } else if (entry.type === 'subrepo') {
        result[key] = `REPO:${entry.hash}`;
      }
    }));
  }

  // ─── Tag ───

  async tag(tagName: string, branchOrNode: string): Promise<void> {
    const nodeId = await this.resolveRef(branchOrNode);
    // Ensure the node exists before tagging
    await this.getNode(nodeId);

    await this.tagsCol.doc(tagName).set({
      name: tagName, head: nodeId,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    this.refCache.set(tagName, nodeId);
  }

  async listTags(options: { limit?: number; startAfter?: string } = {}): Promise<string[]> {
    let query: admin.firestore.Query = this.tagsCol;
    if (options.limit) query = query.limit(options.limit);
    if (options.startAfter) {
      const doc = await this.tagsCol.doc(options.startAfter).get();
      if (doc.exists) query = query.startAfter(doc);
    }
    const snapshot = await query.get();
    return snapshot.docs.map((doc: admin.firestore.QueryDocumentSnapshot) => doc.id);
  }

  // ─── History ───

  async history(branchOrNode: string, limit: number = 10): Promise<MemoryNode[]> {
    let currentNodeId = await this.resolveRef(branchOrNode);
    const result: MemoryNode[] = [];
    while (currentNodeId && result.length < limit) {
      try {
        const nodeData = await this.getNode(currentNodeId);
        result.push(nodeData);
        currentNodeId = nodeData.parentId || '';
      } catch (e) {
        if (e instanceof AgentGitError && e.code === 'NODE_NOT_FOUND') break;
        throw e;
      }
    }
    return result;
  }

  // ─── Merge ───

  async merge(sourceBranch: string, targetBranch: string, author: string): Promise<string | null> {
    return executor.execute(`merge:${sourceBranch}->${targetBranch}`, async () => {
      const sourceHead = await this.resolveRef(sourceBranch);
      const targetHead = await this.resolveRef(targetBranch);

      if (sourceHead === targetHead) return null;

      const lcaId = await this.findLCA(sourceHead, targetHead);
      if (!lcaId) {
        // Default to snapshot spread if no LCA
        const targetNode = await this.checkout(targetBranch);
        const sourceNode = await this.checkout(sourceBranch);
        const mergedData = { ...targetNode?.data, ...sourceNode?.data };
        const treeA = targetNode?.tree || targetNode?.data?.tree || {};
        const treeB = sourceNode?.tree || sourceNode?.data?.tree || {};
        const mergedTree = { ...treeA, ...treeB };

        const res = await this.commit(targetBranch, { ...mergedData, tree: mergedTree }, author, `Merge branch '${sourceBranch}' (no LCA)`);
        await this.recordRefLog(targetBranch, targetHead, res, author, 'merge', `Merge ${sourceBranch}`);
        return res;
      }

      let conflictResult: ConflictResult;
      let newTreeHash: string | undefined;

      const sourceNode = await this.getNode(sourceHead);
      const targetNode = await this.getNode(targetHead);
      const baseNode = await this.getNode(lcaId);

      if (sourceNode?.metadata?.isHierarchical && targetNode?.metadata?.isHierarchical && baseNode?.metadata?.isHierarchical) {
        // High-Performance Hierarchical Merge
        const result = await this.db.runTransaction(async (transaction) => {
          return this.mergeTrees(transaction, baseNode.metadata!.treeHash!, sourceNode.metadata!.treeHash!, targetNode.metadata!.treeHash!);
        });
        
        if (result.conflicts.length > 0) {
          throw new AgentGitError(`Merge conflicts in: ${result.conflicts.join(', ')}`, 'MERGE_CONFLICT', result.conflicts);
        }
        newTreeHash = result.hash;
        const mergedTree: Record<string, string> = {};
        await this.flattenTree(newTreeHash, '', mergedTree);
        conflictResult = { hasConflicts: false, conflicts: [], mergedTree };
      } else {
        // Fallback to Flat Merge
        conflictResult = await this.calculateMerge(lcaId, sourceHead, targetHead);
        if (conflictResult.hasConflicts) {
          throw new AgentGitError(`Merge conflicts in: ${conflictResult.conflicts.join(', ')}`, 'MERGE_CONFLICT', conflictResult.conflicts);
        }
      }

      const resultNodeId = await this.commit(targetBranch, conflictResult.mergedTree, author,
        `Merge branch '${sourceBranch}' into '${targetBranch}'`,
        { 
          metadata: { 
            mergeSource: sourceHead, 
            mergeTarget: targetHead, 
            lca: lcaId,
            ...(newTreeHash ? { treeHash: newTreeHash, isHierarchical: true } : {})
          } 
        }
      );

      await this.recordRefLog(targetBranch, targetHead, resultNodeId, author, 'merge', `Merge ${sourceBranch}`);
      return resultNodeId;
    });
  }

  /**
   * Speculative Merge Simulation: Forecasts conflicts and blast radius without writing a commit.
   * Perfect for "What-If" analysis in agentic swarms.
   */
  async simulateMerge(sourceRef: string, targetRef: string): Promise<ConflictResult & { lcaId: string | null; affectedPaths: string[] }> {
    const sourceHead = await this.resolveRef(sourceRef);
    const targetHead = await this.resolveRef(targetRef);
    const lcaId = await this.findLCA(sourceHead, targetHead);

    if (!lcaId) {
      // If no LCA, everything in source might be new
      const sourceNode = await this.getNode(sourceHead);
      const sourceTree = sourceNode.tree || await this.resolveTree(sourceNode);
      return {
        hasConflicts: false,
        conflicts: [],
        mergedTree: sourceTree,
        lcaId: null,
        affectedPaths: Object.keys(sourceTree)
      };
    }

    const conflictResult = await this.calculateMerge(lcaId, sourceHead, targetHead);
    const sourceNode = await this.getNode(sourceHead);
    const baseNode = await this.getNode(lcaId);

    let affectedPaths: string[] = [];
    if (sourceNode.metadata?.isHierarchical && baseNode.metadata?.isHierarchical) {
       // O(log N) Affected Path detection via hash diffing
       affectedPaths = await this.calculateAffectedPaths(baseNode.metadata.treeHash!, sourceNode.metadata.treeHash!);
    } else {
       const sourceTree = sourceNode.tree || await this.resolveTree(sourceNode);
       const baseTree = baseNode.tree || await this.resolveTree(baseNode);
       affectedPaths = Object.keys(sourceTree).filter(p => sourceTree[p] !== baseTree[p]);
    }

    return {
      ...conflictResult,
      lcaId,
      affectedPaths
    };
  }

  /**
   * Recursively identifies paths that differ between two tree hashes.
   */
  private async calculateAffectedPaths(hashA: string, hashB: string, prefix: string = ''): Promise<string[]> {
    if (hashA === hashB) return [];
    
    const entriesA = await this.getTree(hashA);
    const entriesB = await this.getTree(hashB);
    const allNames = new Set([...Object.keys(entriesA), ...Object.keys(entriesB)]);
    const paths: string[] = [];

    for (const name of allNames) {
      const a = entriesA[name];
      const b = entriesB[name];
      const currentPath = prefix ? `${prefix}/${name}` : name;

      if (!a && b) {
        if (b.type === 'tree') {
          const sub = await this.calculateAffectedPaths('', b.hash, currentPath);
          paths.push(...sub);
        } else {
          paths.push(currentPath);
        }
      } else if (a && !b) {
        paths.push(currentPath);
      } else if (a && b && a.hash !== b.hash) {
        if (a.type === 'tree' && b.type === 'tree') {
          const sub = await this.calculateAffectedPaths(a.hash, b.hash, currentPath);
          paths.push(...sub);
        } else {
          paths.push(currentPath);
        }
      }
    }
    return paths;
  }

  /**
   * Performs a hierarchical three-way merge using Merkle hashes.
   * Drastically faster for large trees as it skips unchanged sub-directories with O(1) comparison.
   */
  public async mergeTrees(
    transaction: admin.firestore.Transaction,
    baseHash: string | null,
    sourceHash: string | null,
    targetHash: string | null
  ): Promise<{ hash: string; conflicts: string[] }> {
    if (sourceHash === targetHash) return { hash: sourceHash!, conflicts: [] };
    if (sourceHash === baseHash) return { hash: targetHash!, conflicts: [] };
    if (targetHash === baseHash) return { hash: sourceHash!, conflicts: [] };

    const baseEntries = baseHash ? (await transaction.get(this.treesCol.doc(baseHash))).data()?.entries || {} : {};
    const sourceEntries = sourceHash ? (await transaction.get(this.treesCol.doc(sourceHash))).data()?.entries || {} : {};
    const targetEntries = targetHash ? (await transaction.get(this.treesCol.doc(targetHash))).data()?.entries || {} : {};

    const allNames = new Set([...Object.keys(baseEntries), ...Object.keys(sourceEntries), ...Object.keys(targetEntries)]);
    const mergedEntries: Record<string, TreeEntry> = {};
    let allConflicts: string[] = [];
    const subTreePromises: Promise<void>[] = [];

    for (const name of allNames) {
      const b = baseEntries[name];
      const s = sourceEntries[name];
      const t = targetEntries[name];

      if (s?.hash === t?.hash) {
        if (s) mergedEntries[name] = s;
        continue;
      }
      if (s?.hash === b?.hash) {
        if (t) mergedEntries[name] = t;
        continue;
      }
      if (t?.hash === b?.hash) {
        if (s) mergedEntries[name] = s;
        continue;
      }

      // Conflict candidate: Both changed and are different
      if (s?.type === 'tree' && t?.type === 'tree') {
        // Recursively merge sub-trees
        const promise = this.mergeTrees(transaction, b?.hash || null, s.hash, t.hash);
        subTreePromises.push(promise.then(res => {
          mergedEntries[name] = { type: 'tree', hash: res.hash };
          allConflicts = allConflicts.concat(res.conflicts.map(c => `${name}/${c}`));
        }));
      } else {
        // Blob vs Blob, Tree vs Blob, etc. -> Conflict
        allConflicts.push(name);
        // Fallback: take target (or source, but let's be consistent)
        if (t) mergedEntries[name] = t;
      }
    }

    await Promise.all(subTreePromises);
    const newHash = await this.writeTree(transaction, mergedEntries);
    return { hash: newHash, conflicts: allConflicts };
  }

  private async calculateMerge(baseId: string, sourceId: string, targetId: string): Promise<ConflictResult> {
    const baseNode = await this.getNode(baseId);
    const sourceNode = await this.getNode(sourceId);
    const targetNode = await this.getNode(targetId);

    // If all are hierarchical, we can do a Merkle-optimized conflict detection
    if (baseNode.metadata?.isHierarchical && sourceNode.metadata?.isHierarchical && targetNode.metadata?.isHierarchical) {
       const result = await this.db.runTransaction(async (transaction) => {
         return this.mergeTrees(transaction, baseNode.metadata!.treeHash!, sourceNode.metadata!.treeHash!, targetNode.metadata!.treeHash!);
       });
       
       // For simplicity and compatibility, we resolve the merged tree into a flat map.
       const mergedTree: Record<string, string> = {};
       await this.flattenTree(result.hash, '', mergedTree);
       return { hasConflicts: result.conflicts.length > 0, conflicts: result.conflicts, mergedTree };
    }

    const baseTree = baseNode.tree || await this.resolveTree(baseNode);
    const sourceTree = sourceNode.tree || await this.resolveTree(sourceNode);
    const targetTree = targetNode.tree || await this.resolveTree(targetNode);

    const allPaths = new Set([...Object.keys(baseTree), ...Object.keys(sourceTree), ...Object.keys(targetTree)]);
    const mergedTree: Record<string, string> = {};
    const conflicts: string[] = [];

    for (const path of allPaths) {
      const b = baseTree[path];
      const s = sourceTree[path];
      const t = targetTree[path];

      if (s === t) {
        if (s) mergedTree[path] = s;
        continue;
      }
      if (s === b) { // Only target (t) changed from base
        if (t) mergedTree[path] = t;
        continue;
      }
      if (t === b) { // Only source (s) changed from base
        if (s) mergedTree[path] = s;
        continue;
      }
      // Conflict: Both changed and they are different
      conflicts.push(path);
    }

    return { hasConflicts: conflicts.length > 0, conflicts, mergedTree };
  }


  // ─── Summarize (Memory Compaction) ───

  async summarize(branchName: string, summaryData: any, author: string, message: string = 'Memory Compaction'): Promise<string> {
    return this.commit(branchName, summaryData, author, message, { type: 'summary' });
  }

  // ─── DIFF ───

  async diff(refA: string, refB: string): Promise<DiffResult> {
    const nodeA = await this.checkout(refA);
    const nodeB = await this.checkout(refB);
    const treeA: Record<string, string> = nodeA?.data?.tree || nodeA?.tree || {};
    const treeB: Record<string, string> = nodeB?.data?.tree || nodeB?.tree || {};

    const allPaths = new Set([...Object.keys(treeA), ...Object.keys(treeB)]);
    const result: DiffResult = { added: [], removed: [], modified: [], unchanged: [] };

    for (const p of allPaths) {
      const inA = p in treeA;
      const inB = p in treeB;
      if (inA && !inB) result.removed.push(p);
      else if (!inA && inB) result.added.push(p);
      else if (treeA[p] !== treeB[p]) result.modified.push(p);
      else result.unchanged.push(p);
    }
    return result;
  }

  // ─── STASH ───

  async stash(branch: string, label?: string): Promise<string> {
    return executor.execute(`stash:${branch}`, async () => {
      const node = await this.checkout(branch);
      if (!node) throw new AgentGitError(`Nothing to stash on '${branch}'`, 'EMPTY_BRANCH');

      const stashRef = this.stashesCol.doc();
      await stashRef.set({
        id: stashRef.id, branch,
        nodeId: node.id, data: node.data, tree: node.tree || {},
        label: label || `stash@{${new Date().toISOString()}}`,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return stashRef.id;
    });
  }

  async stashPop(stashId: string, branch: string, author: string): Promise<string> {
    return executor.execute(`stash-pop:${branch}:${stashId}`, async () => {
      const stashRef = this.stashesCol.doc(stashId);
      const stashDoc = await stashRef.get();
      if (!stashDoc.exists) throw new AgentGitError(`Stash '${stashId}' not found`, 'STASH_NOT_FOUND');

      const stashData = stashDoc.data()!;
      const commitId = await this.commit(branch, stashData.data, author, `Apply stash: ${stashData.label}`, {
        metadata: { stashId, originalBranch: stashData.branch },
      });
      await stashRef.delete();
      return commitId;
    });
  }

  async listStashes(): Promise<StashEntry[]> {
    const snapshot = await this.stashesCol.orderBy('createdAt', 'desc').get();
    return snapshot.docs.map((doc: admin.firestore.QueryDocumentSnapshot) => {
      const d = doc.data();
      return { id: doc.id, branch: d.branch, label: d.label };
    });
  }

  // ─── RESET (Hard) ───

  async reset(branch: string, targetRef: string, author: string, options: { mode?: 'hard' | 'soft'; usage?: Usage; metadata?: Record<string, any> } = {}): Promise<void> {
    return executor.execute(`reset:${branch}`, async () => {
      const targetNodeId = await this.resolveRef(targetRef);
      const branchHeadId = await this.resolveRef(branch);
      const branchRef = this.branchesCol.doc(branch);
      
      // Ensure branch exists
      if (!branchHeadId) throw new AgentGitError(`Branch '${branch}' not found`, 'BRANCH_NOT_FOUND');
      // Ensure target node exists
      await this.getNode(targetNodeId);

      const oldHead = branchHeadId; // The current head before reset
      const mode = options.mode || 'hard';
      let finalNodeId = targetNodeId;

      if (mode === 'soft') {
        // For soft reset, we create a new node that points to the targetNodeId's tree
        // but has the current branch head as its parent. This effectively "rewrites" history
        // by creating a new commit that represents the state of targetNodeId, but keeps
        // the original branch history accessible via its parent.
        const targetNode = await this.getNode(targetNodeId);
        const diffNodeId = this.generateNodeId();
        const diffNode: MemoryNode = {
          id: diffNodeId,
          parentId: branchHeadId, // Parent is the original head of the branch
          data: {}, // Data can be empty or reflect the targetNode's data if needed
          message: `soft reset to ${targetRef}`,
          author,
          timestamp: admin.firestore.FieldValue.serverTimestamp() as admin.firestore.Timestamp,
          type: 'diff', // Or 'snapshot' depending on desired behavior
          tree: targetNode.tree || await this.resolveTree(targetNode), // The tree state of the target
          usage: options.usage,
          metadata: { ...options.metadata, resetMode: 'soft', environment: EnvironmentTracker.capture() },
        };
        await this.nodesCol.doc(diffNodeId).set(diffNode);
        
        // Memory Cache injection
        this.nodeCache.set(diffNodeId, diffNode);
        finalNodeId = diffNodeId;
      }

      await branchRef.update({ head: finalNodeId });
      this.refCache.set(branch, finalNodeId);
      await this.recordRefLog(branch, oldHead, finalNodeId, author, 'reset', `Reset to ${targetRef} (${mode} mode)`);
    });
  }

  // ─── REVERT ───

  async revert(branch: string, nodeIdToRevert: string, author: string): Promise<string> {
    return executor.execute(`revert:${branch}:${nodeIdToRevert}`, async () => {
      const targetNode = await this.getNode(nodeIdToRevert);
      if (targetNode.parentId) {
        const parentNode = await this.getNode(targetNode.parentId);
        return this.commit(branch, parentNode.data, author, `Revert "${targetNode.message}"`, {
          metadata: { revertedNode: nodeIdToRevert },
        });
      } else {
        return this.commit(branch, {}, author, `Revert "${targetNode.message}" (initial commit)`, {
          metadata: { revertedNode: nodeIdToRevert },
        });
      }
    });
  }

  // ─── Maintenance & GC ───

  /**
   * Performs an Enterprise-Grade Mark-and-Sweep Garbage Collection.
   * 1. Vaporizes expired ephemeral Ghost Branches.
   * 2. Prunes unreachable Nodes (Commit History).
   * 3. Prunes unreachable Tree snapshots (Merkle Structure).
   */
  public async gc(): Promise<{ prunedNodes: number, prunedTrees: number, vaporizedBranches: number }> {
    return executor.execute('gc', async () => {
      // 1. Vaporize expired ephemeral Ghost Branches (older than 1 hour)
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      const expiredBranches = await this.branchesCol
        .where('isEphemeral', '==', true)
        .where('createdAt', '<', admin.firestore.Timestamp.fromDate(oneHourAgo))
        .get();

      for (const doc of expiredBranches.docs) {
        await doc.ref.delete();
      }
      if (expiredBranches.size > 0) this.clearTreeCache();

      const reachableNodes = new Set<string>();
      const reachableTrees = new Set<string>();
      
      // 2. Mark: Find all entry points (branches, tags, stashes, reflogs)
      const [branches, tags, stashes, reflog] = await Promise.all([
        this.branchesCol.get(),
        this.tagsCol.get(),
        this.stashesCol.get(),
        this.refLogCol.get()
      ]);

      const heads = new Set<string>([
        ...branches.docs.map(d => d.data().head),
        ...tags.docs.map(d => d.data().head),
        ...stashes.docs.map(d => d.data().nodeId),
        ...reflog.docs.map(d => d.data().newHead),
        ...reflog.docs.map(d => d.data().oldHead)
      ].filter(Boolean));

      // 3. Mark Reachable Nodes & Trees
      for (const nodeId of heads) {
        await this.markReachable(nodeId, reachableNodes, reachableTrees);
      }

      // 4. Sweep Nodes
      const allNodes = await this.nodesCol.get();
      let prunedNodes = 0;
      let batch = this.db.batch();
      let ops = 0;

      for (const doc of allNodes.docs) {
        if (!reachableNodes.has(doc.id)) {
          batch.delete(doc.ref);
          prunedNodes++;
          if (++ops >= 400) { await batch.commit(); batch = this.db.batch(); ops = 0; }
        }
      }
      if (ops > 0) await batch.commit();

      // 5. Sweep Trees
      const allTrees = await this.treesCol.get();
      let prunedTrees = 0;
      batch = this.db.batch();
      ops = 0;

      for (const doc of allTrees.docs) {
        if (!reachableTrees.has(doc.id)) {
          batch.delete(doc.ref);
          prunedTrees++;
          if (++ops >= 400) { await batch.commit(); batch = this.db.batch(); ops = 0; }
        }
      }
      if (ops > 0) await batch.commit();

      return { 
        prunedNodes, 
        prunedTrees, 
        vaporizedBranches: expiredBranches.size 
      };
    });
  }

  private async markReachable(nodeId: string, visitedNodes: Set<string>, visitedTrees: Set<string>): Promise<void> {
    if (visitedNodes.has(nodeId)) return;
    visitedNodes.add(nodeId);

    const node = await this.getNode(nodeId);
    if (!node) return;

    if (node.metadata?.treeHash) {
      await this.markTreeReachable(node.metadata.treeHash, visitedTrees);
    }
    // Also mark legacy flat trees if present
    if (node.tree && !node.metadata?.isHierarchical) {
       // Files are stored in global CAS, we don't prune them yet
    }

    if (node.parentId) {
      await this.markReachable(node.parentId, visitedNodes, visitedTrees);
    }
  }

  private async markTreeReachable(treeHash: string, visitedTrees: Set<string>): Promise<void> {
    if (visitedTrees.has(treeHash)) return;
    visitedTrees.add(treeHash);

    const entries = await this.getTree(treeHash);
    for (const entry of Object.values(entries)) {
      if (entry.type === 'tree') {
        await this.markTreeReachable(entry.hash, visitedTrees);
      }
    }
  }

  // ─── CHERRY-PICK ───

  async cherryPick(nodeId: string, targetBranch: string, author: string): Promise<string> {
    return executor.execute(`cherry-pick:${targetBranch}:${nodeId}`, async () => {
      const sourceNode = await this.getNode(nodeId);
      return this.commit(targetBranch, sourceNode.data, author, `Cherry-pick: ${sourceNode.message}`, {
        type: sourceNode.type,
        metadata: { ...sourceNode.metadata, cherryPickedFrom: nodeId },
      });
    });
  }

  // ─── STATUS ───

  async status(branch: string): Promise<StatusResult> {
    const branchDoc = await this.branchesCol.doc(branch).get();
    if (!branchDoc.exists) throw new AgentGitError(`Branch '${branch}' not found`, 'BRANCH_NOT_FOUND');

    const headNodeId = branchDoc.data()?.head || null;
    let headMessage: string | null = null;
    let headAuthor: string | null = null;
    let files: string[] = [];
    let commitCount = 0;

    if (headNodeId) {
      const headNode = await this.getNode(headNodeId);
      headMessage = headNode.message;
      headAuthor = headNode.author;
      const tree = headNode.data?.tree || headNode.tree || {};
      files = Object.keys(tree).sort();

      let current: string | null = headNodeId;
      while (current) {
        commitCount++;
        const n = await this.nodesCol.doc(current).get();
        current = n.exists ? (n.data() as MemoryNode).parentId : null;
      }
    }

    return { branch, headNodeId, headMessage, headAuthor, fileCount: files.length, files, commitCount };
  }

  // ─── BLAME ───

  async blame(branch: string, filePath: string): Promise<BlameEntry> {
    const normalizedPath = filePath.replace(/^\/+/, '').replace(/\/\/+/g, '/');
    const commits = await this.history(branch, 100);

    for (let i = 0; i < commits.length; i++) {
      const node = commits[i]!;
      const tree = node.data?.tree || node.tree || {};

      if (!(normalizedPath in tree)) {
        if (i > 0) {
          const prev = commits[i - 1]!;
          return { path: normalizedPath, lastAuthor: prev.author, lastMessage: prev.message, lastNodeId: prev.id, lastTimestamp: prev.timestamp };
        }
        break;
      }

      if (i < commits.length - 1) {
        const nextNode = commits[i + 1]!;
        const prevTree = nextNode.data?.tree || nextNode.tree || {};
        if (tree[normalizedPath] !== prevTree[normalizedPath]) {
          return { path: normalizedPath, lastAuthor: node.author, lastMessage: node.message, lastNodeId: node.id, lastTimestamp: node.timestamp };
        }
      } else {
        return { path: normalizedPath, lastAuthor: node.author, lastMessage: node.message, lastNodeId: node.id, lastTimestamp: node.timestamp };
      }
    }

    throw new AgentGitError(`File '${normalizedPath}' not found in history`, 'FILE_NOT_FOUND');
  }

  // ─── REBASE ───

  /**
   * Rebase: Replay commits from 'branch' onto 'ontoRef'.
   * Zero gates. Agent does it, we mirror.
   */
  async rebase(branch: string, ontoRef: string, author: string): Promise<string> {
    return executor.execute(`rebase:${branch}->${ontoRef}`, async () => {
      const ontoNodeId = await this.resolveRef(ontoRef);
      const branchHeadId = await this.resolveRef(branch);

      if (branchHeadId === ontoNodeId) return branchHeadId;

      const lcaId = await this.findLCA(branchHeadId, ontoNodeId);
      if (!lcaId) throw new AgentGitError('No common ancestor found for rebase', 'NO_COMMON_ANCESTOR');

      if (lcaId === branchHeadId) {
        await this.reset(branch, ontoNodeId, author);
        return ontoNodeId;
      }

      const commitsToReplay: MemoryNode[] = [];
      let currentId: string | null = branchHeadId;
      while (currentId && currentId !== lcaId) {
        const node = await this.getNode(currentId);
        commitsToReplay.unshift(node);
        currentId = node.parentId;
      }

      let newHeadId = ontoNodeId;
      for (const commit of commitsToReplay) {
        const newNodeId = await this.commit(branch, commit.data, commit.author, commit.message, {
          type: commit.type,
          metadata: { ...commit.metadata, rebasedFrom: commit.id }
        });
        newHeadId = newNodeId;
      }

      await this.recordRefLog(branch, branchHeadId, newHeadId, author, 'rebase', `Rebase onto ${ontoRef} (${ontoNodeId})`);
      return newHeadId;
    });
  }

  // ─── SQUASH ───

  /**
   * Squash the last N commits of a branch into one.
   */
  async squash(branch: string, count: number, author: string, message: string): Promise<string> {
    return executor.execute(`squash:${branch}`, async () => {
      if (count < 2) throw new AgentGitError('Squash requires at least 2 commits', 'INVALID_SQUASH_COUNT');

      const head = await this.checkout(branch);
      if (!head) throw new AgentGitError('Branch is empty', 'EMPTY_BRANCH');

      const history = await this.history(branch, count + 1);
      if (history.length < count) throw new AgentGitError(`Not enough commits to squash (requested ${count}, found ${history.length})`, 'NOT_ENOUGH_HISTORY');

      const baseNode = history[count];
      const newBaseId = baseNode ? baseNode.id : null;

      const branchRef = this.branchesCol.doc(branch);
      const nodeRef = this.nodesCol.doc();
      const nodeId = nodeRef.id;

      await this.db.runTransaction(async (transaction) => {
        const newNode: MemoryNode = {
          id: nodeId, parentId: newBaseId, data: head.data, message, author,
          timestamp: admin.firestore.Timestamp.now(),
          type: 'snapshot'
        };
        transaction.set(nodeRef, newNode);
        transaction.update(branchRef, { head: nodeId });
      });

      await this.recordRefLog(branch, head.id, nodeId, author, 'commit', `Squash ${count} commits: ${message}`);
      return nodeId;
    });
  }

  // ─── REFLOG ───

  async getRefLog(branch: string, options: { limit?: number } = {}): Promise<RefLogEntry[]> {
    let query = this.refLogCol.where('ref', '==', branch).orderBy('timestamp', 'desc');
    if (options.limit) query = query.limit(options.limit);
    const snapshot = await query.get();
    return snapshot.docs.map(doc => doc.data() as RefLogEntry);
  }

  // ─── ENHANCED LOG ───

  async log(branch: string, options: LogOptions = {}): Promise<MemoryNode[]> {
    const { limit = 100, author, messageRegex, since, until, taskId } = options;
    const history = await this.history(branch, limit);

    return history.filter(node => {
      if (author && node.author !== author) return false;
      if (messageRegex && !new RegExp(messageRegex, 'i').test(node.message)) return false;
      if (since && node.timestamp.toDate() < since) return false;
      if (until && node.timestamp.toDate() > until) return false;
      if (taskId && node.metadata?.taskId !== taskId) return false;
      return true;
    });
  }

  // ─── LCA (Lowest Common Ancestor) ───

  private async findLCA(idA: string, idB: string): Promise<string | null> {
    const ancestorsA = new Set<string>();
    let currA: string | null = idA;
    while (currA) {
      ancestorsA.add(currA);
      const node = await this.getNode(currA);
      currA = node.parentId;
      if (ancestorsA.size > 1000) break; // Safety break
    }

    let currB: string | null = idB;
    while (currB) {
      if (ancestorsA.has(currB)) return currB;
      const node = await this.getNode(currB);
      currB = node.parentId;
    }
    return null;
  }

  // ─── HOOKS ───

  private hooks: Record<string, ((data: any) => Promise<void>)[]> = {};

  registerHook(event: 'pre-commit' | 'post-commit' | 'post-merge', callback: (data: any) => Promise<void>) {
    if (!this.hooks[event]) this.hooks[event] = [];
    this.hooks[event].push(callback);
  }

  private async triggerHook(event: string, data: any) {
    const callbacks = this.hooks[event] || [];
    for (const cb of callbacks) await cb(data);
  }


  // ─── BISECT ───

  /**
   * Bisect: Automated binary search through history to find a "bad" commit.
   * testFn should return true if commit is "good", false if "bad".
   */
  async bisect(badRef: string, goodRef: string, testFn: (node: MemoryNode) => Promise<boolean>): Promise<MemoryNode> {
    const badId = await this.resolveRef(badRef);
    const goodId = await this.resolveRef(goodRef);

    const history = await this.history(badId, 1000);
    const range: MemoryNode[] = [];
    let foundGood = false;
    for (const node of history) {
      range.push(node);
      if (node.id === goodId) {
        foundGood = true;
        break;
      }
    }

    if (!foundGood) throw new AgentGitError('Good ref not found in bad ref history', 'BISECT_INVALID_RANGE');

    let low = 0;
    let high = range.length - 1;
    let firstBad = range[0]!;

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const isGood = await testFn(range[mid]!);
      if (isGood) {
        high = mid - 1;
      } else {
        firstBad = range[mid]!;
        low = mid + 1;
      }
    }
    return firstBad;
  }

  // ─── PATCHING ───

  /**
   * Create a portable patch between two refs.
   */
  async createPatch(fromRef: string, toRef: string): Promise<PatchData> {
    const fromId = await this.resolveRef(fromRef);
    const toId = await this.resolveRef(toRef);

    const history = await this.history(toId, 100);
    const nodes: MemoryNode[] = [];
    const fileIds = new Set<string>();

    for (const node of history) {
      nodes.push(node);
      const tree = node.tree || node.data?.tree || {};
      Object.values(tree).forEach(id => fileIds.add(id as string));
      if (node.id === fromId) break;
    }

    const files: Record<string, any> = {};
    for (const fid of fileIds) {
      const fdoc = await this.filesCol.doc(fid).get();
      if (fdoc.exists) files[fid] = fdoc.data();
    }

    return { baseNodeId: fromId, targetNodeId: toId, nodes, files };
  }

  /**
   * Apply a portable patch to a branch.
   */
  async applyPatch(branch: string, patch: PatchData, author: string): Promise<string> {
    const branchRef = this.branchesCol.doc(branch);
    const branchDoc = await branchRef.get();
    if (!branchDoc.exists) throw new AgentGitError(`Branch ${branch} not found`, 'BRANCH_NOT_FOUND');

    // Import files
    const fileBatch = this.db.batch();
    for (const [fid, fdata] of Object.entries(patch.files)) {
      fileBatch.set(this.filesCol.doc(fid), fdata);
    }
    await fileBatch.commit();

    // Import nodes
    const nodeBatch = this.db.batch();
    for (const node of patch.nodes) {
      nodeBatch.set(this.nodesCol.doc(node.id), node);
    }
    await nodeBatch.commit();

    // Update branch head to the patch target
    await branchRef.update({ head: patch.targetNodeId });
    await this.recordRefLog(branch, branchDoc.data()?.head, patch.targetNodeId, author, 'commit', `Applied patch ${patch.targetNodeId}`);
    return patch.targetNodeId;
  }

  // ─── AUTONOMOUS INTELLIGENCE ───

  /**
   * Semantic Context Routing
   * Analyzes history to find files frequently co-modified with the target file.
   */
  async getContextGraph(branch: string, filePath: string, limit: number = 50): Promise<{ path: string; weight: number }[]> {
    const commits = await this.history(branch, 200); // Analyze last 200 commits for correlations
    const normalizedTarget = filePath.replace(/^\/+/, '').replace(/\/\/+/g, '/');
    const correlations: Record<string, number> = {};

    for (let i = 0; i < commits.length - 1; i++) {
      const curr = commits[i]!;
      const prev = commits[i + 1]!;
      const currTree = curr.data?.tree || curr.tree || {};
      const prevTree = prev.data?.tree || prev.tree || {};

      // Find all changed files in this commit
      const changedFiles = new Set<string>();
      for (const p of Object.keys(currTree)) {
        if (currTree[p] !== prevTree[p]) changedFiles.add(p);
      }
      for (const p of Object.keys(prevTree)) {
        if (!(p in currTree)) changedFiles.add(p);
      }

      // If the target file changed, increase weight of all other co-changed files
      if (changedFiles.has(normalizedTarget)) {
        changedFiles.delete(normalizedTarget);
        for (const cochanged of changedFiles) {
          correlations[cochanged] = (correlations[cochanged] || 0) + 1;
        }
      }
    }

    // Sort by descending correlation weight
    const sorted = Object.entries(correlations)
      .map(([path, weight]) => ({ path, weight }))
      .sort((a, b) => b.weight - a.weight);

    return sorted.slice(0, limit);
  }

  /**
   * Chronological Time Travel
   * Uses the reflog to safely rollback the branch to its exact state before the given timestamp.
   */
  async timeTravel(branch: string, targetTime: Date, author: string): Promise<string> {
    return executor.execute(`time-travel:${branch}`, async () => {
      // Find the first reflog entry older than the target time for this branch
      const reflogSnapshot = await this.refLogCol
        .where('ref', '==', branch)
        .where('timestamp', '<', admin.firestore.Timestamp.fromDate(targetTime))
        .orderBy('timestamp', 'desc')
        .limit(1)
        .get();

      if (reflogSnapshot.empty) {
        throw new AgentGitError(`No reflog entry found before ${targetTime.toISOString()}`, 'NOT_ENOUGH_HISTORY');
      }

      const targetEntry = reflogSnapshot.docs[0]!.data() as RefLogEntry;
      // newHead represents the stable state *after* the operation completed just before targetTime. 
      // If we want the state immediately *before* targetTime, targetEntry.newHead is the correct commit.
      const safeNodeId = targetEntry.newHead;

      await this.reset(branch, safeNodeId, author);
      await this.recordRefLog(branch, null, safeNodeId, author, 'reset', `Time Travel to ${targetTime.toISOString()} (${safeNodeId})`);

      return safeNodeId;
    });
  }

  // ─── AGENTIC SYMBIOSIS ───

  /**
   * Generates a high-level, RAG-ready structural changelog between two references.
   */
  async generateChangelog(baseRef: string, headRef: string): Promise<string> {
    const baseId = await this.resolveRef(baseRef);
    const headId = await this.resolveRef(headRef);

    if (baseId === headId) return 'No changes.';

    const commits = await this.history(headId, 500); // Max 500 commits analyzed
    const path: MemoryNode[] = [];

    let found = false;
    for (const c of commits) {
      path.push(c);
      if (c.id === baseId) {
        found = true;
        break;
      }
    }

    if (!found) throw new AgentGitError(`Base reference '${baseId}' not found in head's history`, 'NOT_ENOUGH_HISTORY');

    // path is now head -> ... -> base+1 -> base
    // Exclude base from the actual applied changes
    const appliedCommits = path.slice(0, path.length - 1).reverse(); // Oldest to newest

    const authors = new Set<string>();
    const filesModified = new Set<string>();
    const messages: string[] = [];

    const baseNode = path[path.length - 1]!;
    const baseTree = baseNode.data?.tree || baseNode.tree || {};
    const headNode = path[0]!;
    const headTree = headNode.data?.tree || headNode.tree || {};

    const added = [];
    const removed = [];
    const modified = [];

    for (const f of Object.keys(headTree)) {
      if (!(f in baseTree)) added.push(f);
      else if (headTree[f] !== baseTree[f]) modified.push(f);
    }
    for (const f of Object.keys(baseTree)) {
      if (!(f in headTree)) removed.push(f);
    }

    for (const c of appliedCommits) {
      authors.add(c.author);
      messages.push(`- [${c.id.substring(0, 7)}] ${c.author}: ${c.message}`);
    }

    return `CHANGELOG: ${baseRef} -> ${headRef}
Authors: ${Array.from(authors).join(', ')}
Total Commits: ${appliedCommits.length}

Files Added (${added.length}): ${added.join(', ') || 'None'}
Files Modified (${modified.length}): ${modified.join(', ') || 'None'}
Files Removed (${removed.length}): ${removed.join(', ') || 'None'}

Commit History:
${messages.join('\n')}`;
  }

  /**
   * Agentic Self-Healing: Finds the last previously known state of a deleted/corrupted file and restores it.
   */
  async recoverFile(branch: string, filePath: string, author: string): Promise<string> {
    return executor.execute(`recover:${branch}:${filePath}`, async () => {
      const normalizedPath = filePath.replace(/^\/+/, '').replace(/\/\/+/g, '/');
      const commits = await this.history(branch, 200);

      let lastKnownDocId: string | null = null;
      let lastKnownCommit: string | null = null;

      for (const commit of commits) {
        const tree = commit.data?.tree || commit.tree || {};
        if (normalizedPath in tree) {
          lastKnownDocId = tree[normalizedPath] as string;
          lastKnownCommit = commit.id;
          break;
        }
      }

      if (!lastKnownDocId) {
        throw new AgentGitError(`Cannot recover '${normalizedPath}': file never existed in recent history.`, 'FILE_NOT_FOUND');
      }

      const branchDoc = await this.branchesCol.doc(branch).get();
      if (!branchDoc.exists) throw new AgentGitError(`Branch ${branch} not found`, 'BRANCH_NOT_FOUND');

      const currentNodeId = branchDoc.data()?.head || null;
      if (!currentNodeId) throw new AgentGitError(`Branch ${branch} has no head`, 'EMPTY_BRANCH');

      const headNode = await this.getNode(currentNodeId);
      const headTree = headNode.data?.tree || headNode.tree || {};

      if (headTree[normalizedPath] === lastKnownDocId) {
        return headNode.id; // Already at the correct state
      }

      const newTree = { ...headTree, [normalizedPath]: lastKnownDocId };
      return this.commit(branch, { tree: newTree }, author, `Recovered ${normalizedPath} from commit ${lastKnownCommit}`, {
        metadata: { treeOp: 'recover', path: normalizedPath, recoveredFrom: lastKnownCommit }
      });
    });
  }

  // ─── HYPER-COGNITION ───

  /**
   * Identifies "Spaghetti Files" or architectural choke points.
   * Ranks files based on Churn (how often modified) and Contention (how many agents modified it).
   */
  async detectChokepoints(branch: string, limit: number = 10): Promise<{ path: string; score: number; churn: number; authors: number }[]> {
    const commits = await this.history(branch, 300); // Scan last 300 commits

    const stats: Record<string, { churn: number; authors: Set<string> }> = {};

    for (let i = 0; i < commits.length - 1; i++) {
      const curr = commits[i]!;
      const prev = commits[i + 1]!;
      const currTree = curr.data?.tree || curr.tree || {};
      const prevTree = prev.data?.tree || prev.tree || {};

      for (const p of Object.keys(currTree)) {
        if (currTree[p] !== prevTree[p]) {
          if (!stats[p]) stats[p] = { churn: 0, authors: new Set() };
          stats[p]!.churn++;
          stats[p]!.authors.add(curr.author);
        }
      }
    }

    const ranked = Object.entries(stats).map(([path, data]) => {
      const authorCount = data.authors.size;
      // Heuristic formula: Choke Point Score = Churn + (Authors^2)
      // Highly contested files by multiple agents score exponentially worse.
      const score = data.churn + Math.pow(authorCount, 2);
      return { path, score, churn: data.churn, authors: authorCount };
    }).sort((a, b) => b.score - a.score);

    return ranked.slice(0, limit);
  }

  /**
   * Recursive Semantic Impact Analysis.
   * Walks the structural commit history to find secondary and tertiary dependencies.
   */
  async calculateBlastRadius(branch: string, filePath: string, maxDepth: number = 2): Promise<{ path: string; depth: number }[]> {
    const radius = new Map<string, number>();
    const queue: { path: string; depth: number }[] = [{ path: filePath, depth: 0 }];
    radius.set(filePath, 0);

    const fullHistory = await this.history(branch, 200);

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.depth >= maxDepth) continue;

      // Extract context graph manually to pass cached history and prevent infinite recursion loops
      const correlations: Record<string, number> = {};
      const normalizedTarget = current.path.replace(/^\/+/, '').replace(/\/\/+/g, '/');

      for (let i = 0; i < fullHistory.length - 1; i++) {
        const curr = fullHistory[i]!;
        const prev = fullHistory[i + 1]!;
        const currTree = curr.data?.tree || curr.tree || {};
        const prevTree = prev.data?.tree || prev.tree || {};

        const changedFiles = new Set<string>();
        for (const p of Object.keys(currTree)) if (currTree[p] !== prevTree[p]) changedFiles.add(p);
        for (const p of Object.keys(prevTree)) if (!(p in currTree)) changedFiles.add(p);

        if (changedFiles.has(normalizedTarget)) {
          changedFiles.delete(normalizedTarget);
          for (const cochanged of changedFiles) {
            correlations[cochanged] = (correlations[cochanged] || 0) + 1;
          }
        }
      }

      // Add files with a high enough correlation string (e.g. co-modified at least 2 times) to the blast radius
      for (const [coPath, weight] of Object.entries(correlations)) {
        if (weight >= 2 && !radius.has(coPath)) {
          radius.set(coPath, current.depth + 1);
          queue.push({ path: coPath, depth: current.depth + 1 });
        }
      }
    }

    const results = Array.from(radius.entries())
      .map(([path, depth]) => ({ path, depth }))
      .filter(item => item.depth > 0) // Exclude the target file itself
      .sort((a, b) => a.depth - b.depth);

    return results;
  }
}



