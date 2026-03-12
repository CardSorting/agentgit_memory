import { AgentGitError } from './errors.js';
import type { Repository, MemoryNode } from './repository.js';
import admin from 'firebase-admin';
import * as crypto from 'node:crypto';
import { AgentIgnore } from './ignore.js';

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

  constructor(db: admin.firestore.Firestore, repo: Repository) {
    this.db = db;
    this.repo = repo;
  }

  private static CLAIM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

  private get filesCol() {
    return this.db.collection(`${this.repo.getBasePath()}/files`);
  }

  private getClaimsCol(branch: string) {
    return this.db.collection(`${this.repo.getBasePath()}/branches/${branch}/claims`);
  }

  /** Deterministic document ID from file content and encoding (CAS) */
  private fileDocId(content: string, encoding: string): string {
    return crypto.createHash('sha256')
      .update(content)
      .update(encoding)
      .digest('hex')
      .slice(0, 32);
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
    options: { encoding?: 'utf-8' | 'base64'; message?: string } = {}
  ): Promise<string> {
    const normalizedPath = this.normalizePath(path);
    if (!normalizedPath) {
      throw new AgentGitError('File path cannot be empty', 'INVALID_PATH');
    }

    await this.checkClaim(branch, normalizedPath, author);

    const ignoreRules = await AgentIgnore.load(this, branch);
    if (ignoreRules.isIgnored(normalizedPath)) {
      throw new AgentGitError(`Cannot write to ignored path: ${normalizedPath}`, 'IGNORED_PATH');
    }

    const encoding = options.encoding || 'utf-8';
    const fileDocId = this.fileDocId(content, encoding);
    const fileRef = this.filesCol.doc(fileDocId);

    const fileEntry: FileEntry = {
      path: normalizedPath,
      content,
      encoding,
      size: Buffer.byteLength(content, encoding === 'base64' ? 'base64' : 'utf-8'),
      updatedAt: admin.firestore.Timestamp.now(),
      author,
    };

    await fileRef.set(fileEntry);

    const message = options.message || `write ${normalizedPath}`;
    
    // Optimization: If branch is ephemeral, use a 'diff' commit type to save space
    const branchDoc = await this.db.doc(`${this.repo.getBasePath()}/branches/${branch}`).get();
    const isEphemeral = branchDoc.exists && branchDoc.data()?.isEphemeral;

    if (isEphemeral) {
      return this.repo.commit(branch, { changes: { [normalizedPath]: fileDocId } }, author, message, {
        type: 'diff',
        metadata: { treeOp: 'write', path: normalizedPath },
      });
    }

    // Standard snapshot commit
    const currentNode = await this.repo.checkout(branch);
    const currentTree: Record<string, string> = currentNode?.tree || {};
    const newTree = { ...currentTree, [normalizedPath]: fileDocId };

    return this.repo.commit(branch, { tree: newTree }, author, message, {
      metadata: { treeOp: 'write', path: normalizedPath },
    });
  }

  /**
   * Read a file from the current head of a branch.
   */
  async readFile(branch: string, path: string): Promise<FileEntry> {
    const normalizedPath = this.normalizePath(path);

    const ignoreRules = await AgentIgnore.load(this, branch);
    if (ignoreRules.isIgnored(normalizedPath)) {
      throw new AgentGitError(`Cannot read ignored path: ${normalizedPath}`, 'IGNORED_PATH');
    }

    const currentNode = await this.repo.checkout(branch);
    if (!currentNode?.tree) {
      throw new AgentGitError(`No file tree on branch '${branch}'`, 'EMPTY_TREE');
    }

    const fileDocId = currentNode.tree[normalizedPath];
    if (!fileDocId) {
      throw new AgentGitError(`File '${normalizedPath}' not found on branch '${branch}'`, 'FILE_NOT_FOUND');
    }

    const fileDoc = await this.filesCol.doc(fileDocId).get();
    if (!fileDoc.exists) {
      throw new AgentGitError(`File document '${fileDocId}' missing from storage`, 'FILE_CORRUPT');
    }

    return fileDoc.data() as FileEntry;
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
    const fileDocId = node.tree?.[normalizedPath];
    if (!fileDocId) {
      throw new AgentGitError(`File '${normalizedPath}' not found at node '${nodeId}'`, 'FILE_NOT_FOUND');
    }

    const fileDoc = await this.filesCol.doc(fileDocId).get();
    if (!fileDoc.exists) {
      throw new AgentGitError(`File document '${fileDocId}' missing from storage`, 'FILE_CORRUPT');
    }

    return fileDoc.data() as FileEntry;
  }

  /**
   * Delete a file from a branch. Creates a new commit with the file removed from the tree.
   */
  async deleteFile(branch: string, path: string, author: string, options: { message?: string } = {}): Promise<string> {
    const normalizedPath = this.normalizePath(path);
    
    await this.checkClaim(branch, normalizedPath, author);

    const ignoreRules = await AgentIgnore.load(this, branch);
    if (ignoreRules.isIgnored(normalizedPath)) {
      throw new AgentGitError(`Cannot delete ignored path: ${normalizedPath}`, 'IGNORED_PATH');
    }

    const currentNode = await this.repo.checkout(branch);
    if (!currentNode?.tree || !(normalizedPath in currentNode.tree)) {
      throw new AgentGitError(`File '${normalizedPath}' not found on branch '${branch}'`, 'FILE_NOT_FOUND');
    }

    const newTree = { ...currentNode.tree };
    delete newTree[normalizedPath];

    const message = options.message || `delete ${normalizedPath}`;
    return this.repo.commit(branch, { tree: newTree }, author, message, {
      metadata: { treeOp: 'delete', path: normalizedPath },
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

    const ignoreRules = await AgentIgnore.load(this, branch);
    entries = entries.filter(([p]) => !ignoreRules.isIgnored(p));

    if (prefix) {
      const normalizedPrefix = this.normalizePath(prefix);
      entries = entries.filter(([p]) => p.startsWith(normalizedPrefix));
    }

    // Resolve file sizes to give agents context on token usage
    const result: {path: string, size: number}[] = [];
    for (const [path, docId] of entries) {
      const doc = await this.filesCol.doc(docId).get();
      const size = doc.exists ? (doc.data()?.size || 0) : 0;
      result.push({ path, size });
    }

    return result.sort((a, b) => a.path.localeCompare(b.path));
  }

  /**
   * Register a sub-repository at a specific directory path.
   * Mirroring `git submodule add`.
   */
  async addSubRepo(branch: string, path: string, subRepoId: string, author: string): Promise<string> {
    const normalizedPath = this.normalizePath(path);
    const currentNode = await this.repo.checkout(branch);
    const currentTree: Record<string, string> = currentNode?.tree || {};
    
    // Sub-repos are stored in the tree map as "REPO:{id}"
    const newTree = { ...currentTree, [normalizedPath]: `REPO:${subRepoId}` };
    
    return this.repo.commit(branch, { tree: newTree }, author, `Add sub-repo ${subRepoId} at ${normalizedPath}`, {
      metadata: { treeOp: 'subrepo_add', path: normalizedPath, subRepoId }
    });
  }

  /**
   * List all sub-repositories registered in this file tree.
   */
  async listSubRepos(branch: string): Promise<Record<string, string>> {
    const currentNode = await this.repo.checkout(branch);
    const tree = currentNode?.tree || {};
    const subs: Record<string, string> = {};
    
    for (const [path, id] of Object.entries(tree)) {
      if (id.startsWith('REPO:')) {
        subs[path] = id.replace('REPO:', '');
      }
    }
    return subs;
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
}
