import { AgentGitError } from './errors.js';
import type { Repository, MemoryNode, TreeEntry, TreeSnapshot } from './repository.js';
import admin from 'firebase-admin';
import * as crypto from 'node:crypto';
import { AgentIgnore } from './ignore.js';
import { TaskMutex } from './mutex.js';

export interface FileEntry {
  path: string;
  content: string;
  encoding: 'utf-8' | 'base64';
  size: number;
  updatedAt: admin.firestore.Timestamp;
  author: string;
}

/**
 * FileTree provides file-level operations on a Repository branch.
 *
 * Each file is stored as a document in the repo's `files` subcollection.
 * The branch head's MemoryNode.tree maps filePath → fileDocId, creating an
 * immutable snapshot of the tree at each commit.
 */
export class FileTree {
  private db: admin.firestore.Firestore;
  private repo: Repository;
  private ignoreCache: Map<string, { rules: AgentIgnore, head: string }> = new Map();

  constructor(db: admin.firestore.Firestore, repo: Repository) {
    this.db = db;
    this.repo = repo;
  }

  private static CLAIM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

  private get filesCol() {
    return this.repo.getGlobalFilesCol();
  }

  private getClaimsCol(branch: string) {
    return this.db.collection(`${this.repo.getBasePath()}/branches/${branch}/claims`);
  }

  /** Deterministic document ID from file content and encoding (CAS) */
  private fileDocId(content: string, encoding: string): string {
    return crypto.createHash('sha256')
      .update(content)
      .update(encoding)
      .digest('hex'); // Full 64 chars
  }

  private normalizePath(path: string): string {
    // Strip leading slash, collapse double slashes
    return path.replace(/^\/+/, '').replace(/\/\/+/g, '/');
  }

  /**
   * Write or update a file on a branch. Creates a new commit with the updated tree.
   */
  async writeFile(
    branch: string,
    path: string,
    content: string,
    author: string,
    options: { encoding?: 'utf-8' | 'base64'; message?: string; decisionIds?: string[] | undefined } = {}
  ): Promise<string> {
    const normalizedPath = this.normalizePath(path);
    if (!normalizedPath) {
      throw new AgentGitError('File path cannot be empty', 'INVALID_PATH');
    }

    await this.checkClaim(branch, normalizedPath, author);

    const currentNode = await this.repo.checkout(branch);
    const ignoreRules = await this.getIgnoreRules(branch, currentNode?.id);
    if (ignoreRules.isIgnored(normalizedPath)) {
      throw new AgentGitError(`Cannot write to ignored path: ${normalizedPath}`, 'IGNORED_PATH');
    }

    const encoding = options.encoding || 'utf-8';
    const fileDocId = this.fileDocId(content, encoding);
    const globalFileRef = this.repo.getGlobalFilesCol().doc(fileDocId);

    const fileEntry: FileEntry = {
      path: normalizedPath,
      content,
      encoding,
      size: Buffer.byteLength(content, encoding === 'base64' ? 'base64' : 'utf-8'),
      updatedAt: admin.firestore.Timestamp.now(),
      author,
    };

    // Warm up the LRU cache immediately
    this.repo.getFileCache().set(fileDocId, fileEntry);

    const nodeId = this.repo.generateNodeId();
    const message = options.message || `write ${normalizedPath}`;

    // Atomic Unit-of-Work: Blob write + Hierarchical Tree Update + Commit in ONE transaction
    return TaskMutex.runExclusive(`repo:${this.repo.getBasePath()}:branch:${branch}`, async () => {
      await this.db.runTransaction(async (transaction) => {
        // 1. Check if blob exists in Global CAS
        const blobDoc = await transaction.get(globalFileRef);
        if (!blobDoc.exists) {
          transaction.set(globalFileRef, fileEntry);
        }

        // 2. Resolve current head
        const currentNode = await this.repo.checkout(branch);
        const rootHash = currentNode?.metadata?.treeHash || null;

        // 3. Build new hierarchical tree
        const treeEntry: TreeEntry = { type: 'blob', hash: fileDocId };
        const newRootHash = await this.writeHierarchy(transaction, rootHash, normalizedPath, treeEntry);

        // 4. Commit
        await this.repo.commitInTransaction(transaction, branch, nodeId, {}, author, message, {
          metadata: { 
            treeOp: 'write', 
            path: normalizedPath, 
            treeHash: newRootHash,
            isHierarchical: true 
          },
        });
      });

      return nodeId;
    });
  }

  /**
   * Recursively builds a hierarchical Merkle tree by path.
   */
  private async writeHierarchy(
    transaction: admin.firestore.Transaction,
    currentRootHash: string | null,
    path: string,
    entry: TreeEntry | null // null means delete
  ): Promise<string> {
    const parts = path.split('/');
    const name = parts[0]!;
    const remaining = parts.slice(1).join('/');

    let entries: Record<string, TreeEntry> = {};
    if (currentRootHash) {
      // OPTIMIZATION: Read directly from L1 Cache or casual database fetch via Repository
      // Transactional locks on CAS hashes are dead-weight since the hashes point to immutable data.
      const snap = await this.repo.readTree(currentRootHash);
      if (snap && snap.entries) {
        entries = { ...snap.entries };
      }
    }

    if (remaining) {
      // It's a directory
      const subTreeEntry = entries[name];
      const subTreeHash = (subTreeEntry?.type === 'tree') ? subTreeEntry.hash : null;
      const newSubTreeHash = await this.writeHierarchy(transaction, subTreeHash, remaining, entry);
      entries[name] = { type: 'tree', hash: newSubTreeHash };
    } else {
      // It's the file itself
      if (entry) {
        entries[name] = entry;
      } else {
        delete entries[name];
      }
    }

    return this.repo.writeTree(transaction, entries);
  }

  /**
   * Read a file from the current head of a branch.
   */
  async readFile(branch: string, path: string): Promise<FileEntry> {
    const normalizedPath = this.normalizePath(path);

    const currentNode = await this.repo.checkout(branch);
    const ignoreRules = await this.getIgnoreRules(branch, currentNode?.id);
    if (ignoreRules.isIgnored(normalizedPath)) {
      throw new AgentGitError(`Cannot read ignored path: ${normalizedPath}`, 'IGNORED_PATH');
    }

    let fileDocId: string | undefined;

    if (currentNode?.metadata?.isHierarchical && currentNode.metadata.treeHash) {
      // Hierarchical Lookup (O(log N))
      fileDocId = await this.resolvePathToHash(currentNode.metadata.treeHash, normalizedPath);
    } else {
      // Legacy flat lookup / fallback
      if (!currentNode?.tree) {
        throw new AgentGitError(`No file tree on branch '${branch}'`, 'EMPTY_TREE');
      }
      fileDocId = currentNode.tree[normalizedPath];
    }

    if (!fileDocId) {
      throw new AgentGitError(`File '${normalizedPath}' not found on branch '${branch}'`, 'FILE_NOT_FOUND');
    }

    // Sub-repos appear as "REPO:{id}"
    if (fileDocId.startsWith('REPO:')) {
      throw new AgentGitError(`Path '${normalizedPath}' is a sub-repo, use listSubRepos to inspect.`, 'INVALID_PATH');
    }

    // CHECK CACHE
    const cachedFile = this.repo.getFileCache().get(fileDocId);
    if (cachedFile) return cachedFile;

    const fileDoc = await this.filesCol.doc(fileDocId).get();
    if (!fileDoc.exists) {
      throw new AgentGitError(`File document '${fileDocId}' missing from storage`, 'FILE_CORRUPT');
    }

    const data = fileDoc.data() as FileEntry;
    this.repo.getFileCache().set(fileDocId, data);
    return data;
  }

  /**
   * Recursively traverses the Merkle tree to find a specific path's hash.
   */
  private async resolvePathToHash(treeHash: string, path: string): Promise<string | undefined> {
    const parts = path.split('/');
    const name = parts[0]!;
    const remaining = parts.slice(1).join('/');

    const entries = await this.repo.getTree(treeHash);
    const entry = entries[name];

    if (!entry) return undefined;

    if (remaining) {
      if (entry.type !== 'tree') return undefined; // Expected dir but found file
      return this.resolvePathToHash(entry.hash, remaining);
    } else {
      return entry.type === 'blob' ? entry.hash : `REPO:${entry.hash}`;
    }
  }

  /**
   * Read a file as it existed at a specific commit node.
   */
  async readFileAtNode(nodeId: string, path: string): Promise<FileEntry> {
    const normalizedPath = this.normalizePath(path);
    const nodeDoc = await this.db.doc(`${this.repo.getBasePath()}/nodes/${nodeId}`).get();
    if (!nodeDoc.exists) {
      throw new AgentGitError(`Node '${nodeId}' not found`, 'NODE_NOT_FOUND');
    }

    const node = nodeDoc.data() as MemoryNode;
    const resolvedTree = node.tree || await this.repo.resolveTree(node);
    const fileDocId = resolvedTree[normalizedPath];
    if (!fileDocId) {
      throw new AgentGitError(`File '${normalizedPath}' not found at node '${nodeId}'`, 'FILE_NOT_FOUND');
    }

    // CHECK CACHE
    const cachedFile = this.repo.getFileCache().get(fileDocId);
    if (cachedFile) return cachedFile;

    const fileDoc = await this.filesCol.doc(fileDocId).get();
    if (!fileDoc.exists) {
      throw new AgentGitError(`File document '${fileDocId}' missing from storage`, 'FILE_CORRUPT');
    }

    const data = fileDoc.data() as FileEntry;
    this.repo.getFileCache().set(fileDocId, data);
    return data;
  }

  /**
   * Delete a file from a branch. Creates a new commit with the file removed from the tree.
   */
  async deleteFile(branch: string, path: string, author: string, options: { message?: string } = {}): Promise<string> {
    const normalizedPath = this.normalizePath(path);
    
    await this.checkClaim(branch, normalizedPath, author);

    const nodeId = this.repo.generateNodeId();
    const message = options.message || `delete ${normalizedPath}`;

    return TaskMutex.runExclusive(`repo:${this.repo.getBasePath()}:branch:${branch}`, async () => {
      await this.db.runTransaction(async (transaction) => {
        const currentNode = await this.repo.checkout(branch);
        const rootHash = currentNode?.metadata?.treeHash || null;

        if (!rootHash) {
          throw new AgentGitError(`File '${normalizedPath}' not found on empty branch`, 'FILE_NOT_FOUND');
        }

        const newRootHash = await this.writeHierarchy(transaction, rootHash, normalizedPath, null);

        await this.repo.commitInTransaction(transaction, branch, nodeId, {}, author, message, {
          metadata: { 
            treeOp: 'delete', 
            path: normalizedPath, 
            treeHash: newRootHash,
            isHierarchical: true 
          },
        });
      });
      return nodeId;
    });
  }

  /**
   * List all files on a branch, optionally filtered by a directory prefix.
   * Returns paths alongside their structural file sizes for LLM context management.
   */
  async listFiles(branch: string, prefix?: string): Promise<{path: string, size: number}[]> {
    const currentNode = await this.repo.checkout(branch);
    if (!currentNode?.tree) {
      return [];
    }

    let entries = Object.entries(currentNode.tree);

    const ignoreRules = await this.getIgnoreRules(branch, currentNode.id);
    entries = entries.filter(([p, id]) => !id.startsWith('REPO:') && !ignoreRules.isIgnored(p));

    if (prefix) {
      const normalizedPrefix = this.normalizePath(prefix);
      entries = entries.filter(([p]) => p.startsWith(normalizedPrefix));
    }

    if (entries.length === 0) return [];

    const result: {path: string, size: number}[] = [];
    const missingDocs: { path: string, docId: string }[] = [];

    // L1 CACHE PRE-FETCH: Resolve all sizes possible from RAM instantly
    for (const [path, docId] of entries) {
      const cached = this.repo.getFileCache().get(docId);
      if (cached) {
        result.push({ path, size: cached.size || 0 });
      } else {
        missingDocs.push({ path, docId });
      }
    }

    // BATCH OPTIMIZATION: Only hit Firestore for blobs completely missing from RAM
    if (missingDocs.length > 0) {
      const docRefs = missingDocs.map(item => this.filesCol.doc(item.docId));
      const snaps = await this.db.getAll(...docRefs);
      
      snaps.forEach((snap, i) => {
        const item = missingDocs[i]!;
        let size = 0;
        if (snap.exists) {
           const data = snap.data() as FileEntry;
           size = data.size || 0;
           // Warm the cache for future `listFiles` hits
           this.repo.getFileCache().set(item.docId, data);
        }
        result.push({ path: item.path, size });
      });
    }

    return result.sort((a, b) => a.path.localeCompare(b.path));
  }

  /**
   * Register a sub-repository at a specific directory path.
   * Mirroring `git submodule add`.
   */
  async addSubRepo(branch: string, path: string, subRepoId: string, author: string): Promise<string> {
    const normalizedPath = this.normalizePath(path);
    const nodeId = this.repo.generateNodeId();

    return TaskMutex.runExclusive(`repo:${this.repo.getBasePath()}:branch:${branch}`, async () => {
      await this.db.runTransaction(async (transaction) => {
        const currentNode = await this.repo.checkout(branch);
        const rootHash = currentNode?.metadata?.treeHash || null;

        const newRootHash = await this.writeHierarchy(transaction, rootHash, normalizedPath, { type: 'subrepo', hash: subRepoId });

        await this.repo.commitInTransaction(transaction, branch, nodeId, {}, author, `Add sub-repo ${subRepoId} at ${normalizedPath}`, {
          metadata: { treeOp: 'subrepo_add', path: normalizedPath, subRepoId, treeHash: newRootHash, isHierarchical: true }
        });
      });
      return nodeId;
    });
  }

  /**
   * List all sub-repositories registered in this file tree.
   */
  async listSubRepos(branch: string): Promise<Record<string, string>> {
    const currentNode = await this.repo.checkout(branch);
    if (!currentNode) return {};
    
    // Use resolved flat tree for full listing
    const tree = currentNode.tree || await this.repo.resolveTree(currentNode);
    const subs: Record<string, string> = {};
    
    for (const [path, id] of Object.entries(tree)) {
      if ((id as string).startsWith('REPO:')) {
        subs[path] = (id as string).replace('REPO:', '');
      }
    }
    return subs;
  }

  /**
   * Move or rename a file atomically.
   */
  async moveFile(branch: string, fromPath: string, toPath: string, author: string, options: { message?: string } = {}): Promise<string> {
    const from = this.normalizePath(fromPath);
    const to = this.normalizePath(toPath);
    
    await this.checkClaim(branch, from, author);
    await this.checkClaim(branch, to, author);

    const nodeId = this.repo.generateNodeId();
    const message = options.message || `move ${from} to ${to}`;

    return TaskMutex.runExclusive(`repo:${this.repo.getBasePath()}:branch:${branch}`, async () => {
      await this.db.runTransaction(async (transaction) => {
        const currentNode = await this.repo.checkout(branch);
        const rootHash = currentNode?.metadata?.treeHash || null;

        // 1. Get blob hash from 'from' path
        const flatTree = await this.repo.resolveTree(currentNode!);
        const blobHash = flatTree[from];
        if (!blobHash) throw new AgentGitError(`Source file '${from}' not found`, 'FILE_NOT_FOUND');

        // 2. Delete 'from', then write 'to'
        const intermediateHash = await this.writeHierarchy(transaction, rootHash, from, null);
        const newRootHash = await this.writeHierarchy(transaction, intermediateHash, to, { type: 'blob', hash: blobHash });

        await this.repo.commitInTransaction(transaction, branch, nodeId, {}, author, message, {
          metadata: { treeOp: 'move', from, to, treeHash: newRootHash, isHierarchical: true },
        });
      });
      return nodeId;
    });
  }

  /**
   * Copy a file atomically using CAS pointers (zero storage overhead).
   */
  async copyFile(branch: string, fromPath: string, toPath: string, author: string, options: { message?: string } = {}): Promise<string> {
    const from = this.normalizePath(fromPath);
    const to = this.normalizePath(toPath);

    const nodeId = this.repo.generateNodeId();
    const message = options.message || `copy ${from} to ${to}`;

    return TaskMutex.runExclusive(`repo:${this.repo.getBasePath()}:branch:${branch}`, async () => {
      await this.db.runTransaction(async (transaction) => {
        const currentNode = await this.repo.checkout(branch);
        const rootHash = currentNode?.metadata?.treeHash || null;

        const flatTree = await this.repo.resolveTree(currentNode!);
        const blobHash = flatTree[from];
        if (!blobHash) throw new AgentGitError(`Source file '${from}' not found`, 'FILE_NOT_FOUND');

        const newRootHash = await this.writeHierarchy(transaction, rootHash, to, { type: 'blob', hash: blobHash });

        await this.repo.commitInTransaction(transaction, branch, nodeId, {}, author, message, {
          metadata: { treeOp: 'copy', from, to, treeHash: newRootHash, isHierarchical: true },
        });
      });
      return nodeId;
    });
  }

  /**
   * Returns a recursive, nested representation of the file tree.
   * Useful for LLMs to understand directory structure.
   */

  /**
   * Lists entries in a specific directory using Merkle tree traversal.
   * Perfect for lazy-loading UI components.
   */
  async listDirectory(branch: string, path: string = ''): Promise<{ name: string; type: 'blob' | 'tree' | 'subrepo'; hash: string }[]> {
    const normalizedPath = this.normalizePath(path);
    const node = await this.repo.checkout(branch);

    if (node?.metadata?.isHierarchical && node.metadata.treeHash) {
      const treeHash = normalizedPath === '' 
        ? node.metadata.treeHash 
        : await this.resolvePathToHash(node.metadata.treeHash, normalizedPath);
      
      if (!treeHash) throw new AgentGitError(`Directory '${normalizedPath}' not found`, 'FILE_NOT_FOUND');
      
      const entries = await this.repo.getTree(treeHash);
      return Object.entries(entries).map(([name, entry]) => ({
        name,
        ...entry
      }));
    } else {
      // Fallback for flat trees: filter paths by prefix
      const tree = node?.tree || {};
      const prefix = normalizedPath === '' ? '' : normalizedPath.endsWith('/') ? normalizedPath : `${normalizedPath}/`;
      
      const entriesMap = new Map<string, { type: 'blob' | 'tree' | 'subrepo'; hash: string }>();
      
      for (const [p, hash] of Object.entries(tree)) {
        if (p.startsWith(prefix)) {
          const relative = p.slice(prefix.length);
          const name = relative.split('/')[0]!;
          if (relative.includes('/')) {
            entriesMap.set(name, { type: 'tree', hash: '' });
          } else {
            const type = hash.startsWith('REPO:') ? 'subrepo' : 'blob';
            const realHash = type === 'subrepo' ? hash.slice(5) : hash;
            entriesMap.set(name, { type, hash: realHash });
          }
        }
      }
      return Array.from(entriesMap.entries()).map(([name, entry]) => ({ name, ...entry }));
    }
  }

  /**
   * Returns a recursive, nested representation of the file tree.
   * Now optimized for both flat and Merkle trees.
   */
  async getRecursiveTree(branch: string): Promise<any> {
    const node = await this.repo.checkout(branch);
    if (node?.metadata?.isHierarchical && node.metadata.treeHash) {
      return this.buildRecursiveHierarchy(node.metadata.treeHash);
    }
    
    // Legacy fallback
    if (!node?.tree) return {};
    const tree: any = {};
    for (const path of Object.keys(node.tree)) {
      const parts = path.split('/');
      let curr = tree;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i]!;
        if (i === parts.length - 1) {
          curr[part] = node.tree[path];
        } else {
          curr[part] = curr[part] || {};
          curr = curr[part];
        }
      }
    }
    return tree;
  }

  private async buildRecursiveHierarchy(treeHash: string): Promise<any> {
    const entries = await this.repo.getTree(treeHash);
    const result: any = {};
    for (const [name, entry] of Object.entries(entries)) {
      if (entry.type === 'tree') {
        result[name] = await this.buildRecursiveHierarchy(entry.hash);
      } else {
        result[name] = entry.hash;
      }
    }
    return result;
  }


  // ─── AGENTIC SWARM FILE CLAIMING ───

  /**
   * Internal claim validator. Throws FILE_LOCKED if another agent holds the claim.
   */
  private async checkClaim(branch: string, normalizedPath: string, author: string): Promise<void> {
    const encodedPath = encodeURIComponent(normalizedPath);
    const claimDoc = await this.getClaimsCol(branch).doc(encodedPath).get();
    
    if (claimDoc.exists) {
      const data = claimDoc.data();
      const claimer = data?.author;
      const expiresAt = data?.expiresAt?.toDate();

      // If claim exists and hasn't expired, and is held by someone else, throw error
      if (claimer && claimer !== author && expiresAt && expiresAt > new Date()) {
        throw new AgentGitError(`File '${normalizedPath}' is currently locked/claimed by agent: ${claimer}`, 'FILE_LOCKED');
      }
    }
  }

  /**
   * Claim a file for exclusive swarm editing. Prevents other agents from modifying it.
   */
  async claimFile(branch: string, path: string, author: string): Promise<void> {
    const normalizedPath = this.normalizePath(path);
    const encodedPath = encodeURIComponent(normalizedPath);
    const claimRef = this.getClaimsCol(branch).doc(encodedPath);

    await this.db.runTransaction(async (t) => {
      const doc = await t.get(claimRef);
      if (doc.exists) {
          const data = doc.data();
          const expiresAt = data?.expiresAt?.toDate();
          if (data?.author !== author && expiresAt && expiresAt > new Date()) {
            throw new AgentGitError(`Cannot claim '${normalizedPath}', already claimed by ${data?.author}`, 'FILE_LOCKED');
          }
        }
        t.set(claimRef, { 
          author, 
          timestamp: admin.firestore.Timestamp.now(),
          expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + FileTree.CLAIM_TTL_MS)
        });
    });
  }

  /**
   * Release a previously claimed file.
   */
  async releaseFile(branch: string, path: string, author: string): Promise<void> {
    const normalizedPath = this.normalizePath(path);
    const encodedPath = encodeURIComponent(normalizedPath);
    const claimRef = this.getClaimsCol(branch).doc(encodedPath);

    await this.db.runTransaction(async (t) => {
      const doc = await t.get(claimRef);
      if (doc.exists) {
        if (doc.data()?.author !== author) {
          throw new AgentGitError(`Cannot release '${normalizedPath}', it is owned by ${doc.data()?.author}`, 'FILE_LOCKED');
        }
        t.delete(claimRef);
      }
    });
  }

  /**
   * Internal helper to load and cache ignore rules per branch head.
   */
  private async getIgnoreRules(branch: string, headId?: string | null): Promise<AgentIgnore> {
    if (!headId) return new AgentIgnore('');
    
    const cached = this.ignoreCache.get(branch);
    if (cached && cached.head === headId) {
      return cached.rules;
    }

    const rules = await AgentIgnore.load(this, branch);
    this.ignoreCache.set(branch, { rules, head: headId });
    return rules;
  }
}
