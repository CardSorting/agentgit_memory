import { Connection } from './connection.js';
import { AgentGitError } from './errors.js';
import { Repository } from './repository.js';
import { executor } from './executor.js';
import * as admin from 'firebase-admin';

export interface WorkspaceInfo {
  userId: string;
  workspaceId: string;
  createdAt: admin.firestore.Timestamp;
  sharedMemoryLayer?: string[];
}

/**
 * Workspace scopes AgentGit operations to a specific user silo.
 * Repositories are stored at users/{userId}/repositories/...
 */
export class Workspace {
  private db: admin.firestore.Firestore;
  readonly userId: string;
  readonly workspaceId: string;
  public sharedMemoryLayer: string[] = [];

  constructor(connection: Connection, userId: string, workspaceId: string, private taskId?: string) {
    if (!userId || !userId.trim()) {
      throw new AgentGitError('userId is required', 'INVALID_USER_ID');
    }
    if (!workspaceId || !workspaceId.trim()) {
      throw new AgentGitError('workspaceId is required', 'INVALID_WORKSPACE_ID');
    }
    this.db = connection.getFirestore();
    this.userId = userId.trim();
    this.workspaceId = workspaceId.trim();
  }

  /** Base Firestore path for this specific workspace metadata */
  get workspacePath(): string {
    return `users/${this.userId}/workspaces/${this.workspaceId}`;
  }
  
  /** Base path for the user silo where repositories live */
  get userBasePath(): string {
    return `users/${this.userId}`;
  }

  private get reposCol() {
    return this.db.collection(`${this.userBasePath}/repositories`);
  }

  private get workspaceRef() {
    return this.db.doc(this.workspacePath);
  }

  private get userRef() {
    return this.db.doc(this.userBasePath);
  }

  /**
   * Initialize the workspace in Firestore, creating user and workspace docs if they
   * don't exist.
   */
  async init(): Promise<void> {
    await executor.execute(`workspace:init:${this.userId}:${this.workspaceId}`, async () => {
      const userDoc = await this.userRef.get();
      if (!userDoc.exists) {
        await this.userRef.set({
          userId: this.userId,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
      const wsDoc = await this.workspaceRef.get();
      if (!wsDoc.exists) {
        await this.workspaceRef.set({
          workspaceId: this.workspaceId,
          userId: this.userId,
          sharedMemoryLayer: [],
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        this.sharedMemoryLayer = [];
      } else {
        this.sharedMemoryLayer = wsDoc.data()?.sharedMemoryLayer || [];
      }
    });
  }

  /**
   * Create a new repository in this user's silo and return a Repository handle.
   */
  async createRepo(repoId: string, defaultBranch: string = 'main'): Promise<Repository> {
    return executor.execute(`repo:create:${repoId}`, async () => {
      const repoRef = this.reposCol.doc(repoId);
      const existing = await repoRef.get();
      if (existing.exists) {
        throw new AgentGitError(`Repository '${repoId}' already exists for this user`, 'REPO_EXISTS');
      }
      await repoRef.set({
        repoId,
        workspaceId: this.workspaceId,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        defaultBranch,
      });

      const repo = new Repository(this.db, `${this.userBasePath}/repositories/${repoId}`);
      if (this.taskId) repo.setTaskId(this.taskId);
      await repo.createBranch(defaultBranch);
      return repo;
    });
  }

  /**
   * Get an existing repository handle.
   */
  async getRepo(repoId: string): Promise<Repository> {
    const repoRef = this.reposCol.doc(repoId);
    const doc = await repoRef.get();
    if (!doc.exists) {
      throw new AgentGitError(`Repository '${repoId}' not found`, 'REPO_NOT_FOUND');
    }
    const repo = new Repository(this.db, `${this.userBasePath}/repositories/${repoId}`);
    if (this.taskId) repo.setTaskId(this.taskId);
    return repo;
  }

  /**
   * List all repositories in this workspace (filtered by workspaceId).
   */
  /**
   * List repositories in this workspace with pagination.
   */
  async listRepos(options: { limit?: number; startAfter?: string } = {}): Promise<string[]> {
    let query: admin.firestore.Query = this.reposCol;
    if (options.limit) query = query.limit(options.limit);
    if (options.startAfter) {
      const doc = await this.reposCol.doc(options.startAfter).get();
      if (doc.exists) query = query.startAfter(doc);
    }
    // Filter repos by workspaceId since they are now in a shared user collection
    query = query.where('workspaceId', '==', this.workspaceId);
    
    const snapshot = await query.get();
    return snapshot.docs.map(doc => doc.id);
  }

  /**
   * Delete a repository and all its subcollections (branches, nodes, tags, files).
   * WARNING: This is destructive.
   */
  async deleteRepo(repoId: string): Promise<void> {
    const repoRef = this.reposCol.doc(repoId);
    const doc = await repoRef.get();
    if (!doc.exists) {
      throw new AgentGitError(`Repository '${repoId}' not found`, 'REPO_NOT_FOUND');
    }
    // Delete subcollections with chunked batching
    const subcollections = ['branches', 'nodes', 'tags', 'files', 'reflog', 'stashes', 'trees'];
    const CHUNK_SIZE = 400;

    for (const sub of subcollections) {
      const col = repoRef.collection(sub);
      const docs = await col.listDocuments();
      
      let i = 0;
      while (i < docs.length) {
        const batch = this.db.batch();
        const chunk = docs.slice(i, i + CHUNK_SIZE);
        for (const d of chunk) {
          batch.delete(d);
        }
        await batch.commit();
        i += CHUNK_SIZE;
      }
    }
    await repoRef.delete();
  }

  /**
   * Fork: Deep-copy an existing repo into a new repo within this workspace.
   * The agent gets full, immediate access — no approval flow.
   */
  async fork(sourceRepoId: string, newRepoId: string): Promise<Repository> {
    return executor.execute(`repo:fork:${sourceRepoId}->${newRepoId}`, async () => {
      const sourceRef = this.reposCol.doc(sourceRepoId);
      const sourceDoc = await sourceRef.get();
      if (!sourceDoc.exists) {
        throw new AgentGitError(`Source repo '${sourceRepoId}' not found`, 'REPO_NOT_FOUND');
      }

      const newRepoRef = this.reposCol.doc(newRepoId);
      const existingNew = await newRepoRef.get();
      if (existingNew.exists) {
        throw new AgentGitError(`Repo '${newRepoId}' already exists`, 'REPO_EXISTS');
      }

      await newRepoRef.set({
        repoId: newRepoId,
        forkedFrom: sourceRepoId,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      // Copy all subcollections with chunked batching
      const subcollections = ['branches', 'nodes', 'tags', 'files', 'reflog', 'stashes', 'trees'];
      const CHUNK_SIZE = 400;

      for (const sub of subcollections) {
        const snapshot = await sourceRef.collection(sub).get();
        let i = 0;
        while (i < snapshot.size) {
          const batch = this.db.batch();
          const chunk = snapshot.docs.slice(i, i + CHUNK_SIZE);
          for (const d of chunk) {
            batch.set(newRepoRef.collection(sub).doc(d.id), d.data());
          }
          await batch.commit();
          i += CHUNK_SIZE;
        }
      }

      const repo = new Repository(this.db, `${this.userBasePath}/repositories/${newRepoId}`);
      if (this.taskId) repo.setTaskId(this.taskId);
      return repo;
    });
  }

  /**
   * Clone: Copy a repository from a remote workspace into this workspace.
   */
  async clone(remoteWs: Workspace, remoteRepoId: string, localRepoId: string): Promise<Repository> {
    return this.forkFromRemote(remoteWs, remoteRepoId, localRepoId);
  }

  /**
   * Push: Sync local branch to remote repository.
   */
  async push(localRepoId: string, branch: string, remoteWs: Workspace, remoteRepoId: string): Promise<void> {
    await executor.execute(`repo:push:${localRepoId}:${branch}`, async () => {
      const localRepo = await this.getRepo(localRepoId);
      const remoteRepo = await remoteWs.getRepo(remoteRepoId);
      const localHead = await localRepo.resolveRef(branch);
      const history = await localRepo.history(branch, 100);

      const remoteDb = remoteRepo.getDb();
      const remoteBasePath = remoteRepo.getBasePath();
      const remoteNodesCol = remoteDb.collection(`${remoteBasePath}/nodes`);
      const remoteTreesCol = remoteDb.collection(`${remoteBasePath}/trees`);
      
      // Global CAS paths
      const localSharedFiles = this.db.collection(`${this.userBasePath}/_shared/files`);
      const remoteSharedFiles = remoteDb.collection(`${remoteWs.userBasePath}/_shared/files`);

      const nodesToSync = history;
      const treeHashesToSync = new Set<string>();
      const blobsToSync = new Set<string>();

      // 1. Collect all Merkle nodes and Blobs
      for (const node of nodesToSync) {
        if (node.metadata?.isHierarchical && node.metadata.treeHash) {
          await this._collectMerkleAssets(node.metadata.treeHash, treeHashesToSync, blobsToSync, localRepo.getBasePath());
        } else {
          // Fallback: collect from old flat tree if present
          const tree = node.tree || node.data?.tree || {};
          Object.values(tree).forEach(h => blobsToSync.add(h as string));
        }
      }

      // 2. Sync Nodes (Transactional Batching)
      await this._syncCollection(nodesToSync, remoteNodesCol, remoteDb);

      // 3. Sync Trees
      const treesToSync = await Promise.all(Array.from(treeHashesToSync).map(async h => {
        const snap = await this.db.doc(`${localRepo.getBasePath()}/trees/${h}`).get();
        return { id: h, ...snap.data() };
      }));
      await this._syncCollection(treesToSync, remoteTreesCol, remoteDb);

      // 4. Sync Blobs (Global CAS)
      const isSameUser = this.userId === remoteWs.userId;
      if (!isSameUser) {
        const blobsData = await Promise.all(Array.from(blobsToSync).map(async h => {
          const snap = await localSharedFiles.doc(h).get();
          return snap.exists ? { id: h, ...snap.data() } : null;
        }));
        await this._syncCollection(blobsData.filter(b => b !== null), remoteSharedFiles, remoteDb);
      }

      // 5. Update remote branch head
      const remoteBranches = remoteDb.collection(`${remoteBasePath}/branches`);
      await remoteBranches.doc(branch).set({
        name: branch, head: localHead,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    });
  }

  private async _collectMerkleAssets(hash: string, treeHashes: Set<string>, blobs: Set<string>, repoPath: string): Promise<void> {
    if (treeHashes.has(hash)) return;
    treeHashes.add(hash);
    
    const treeDoc = await this.db.doc(`${repoPath}/trees/${hash}`).get();
    if (!treeDoc.exists) return;
    
    const entries = treeDoc.data()?.entries || {};
    for (const entry of Object.values(entries) as any[]) {
      if (entry.type === 'tree') {
        await this._collectMerkleAssets(entry.hash, treeHashes, blobs, repoPath);
      } else if (entry.type === 'blob') {
        blobs.add(entry.hash);
      }
    }
  }

  private async _syncCollection(items: any[], targetCol: admin.firestore.CollectionReference, targetDb: admin.firestore.Firestore): Promise<void> {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const batch = targetDb.batch();
      const chunk = items.slice(i, i + CHUNK_SIZE);
      for (const item of chunk) {
        batch.set(targetCol.doc(item.id || item.itemId), item, { merge: true });
      }
      await batch.commit();
    }
  }

  /**
   * Pull: Sync remote branch to local repository.
   */
  async pull(localRepoId: string, branch: string, remoteWs: Workspace, remoteRepoId: string): Promise<void> {
    // Pull is push in reverse
    await remoteWs.push(remoteRepoId, branch, this, localRepoId);
  }

  private async forkFromRemote(remoteWs: Workspace, remoteRepoId: string, newRepoId: string): Promise<Repository> {
    const remoteRepo = await remoteWs.getRepo(remoteRepoId);
    const sourceRef = remoteRepo.getDb().doc(remoteRepo.getBasePath());
    
    const newRepoRef = this.reposCol.doc(newRepoId);
    await newRepoRef.set({
      repoId: newRepoId,
      workspaceId: this.workspaceId,
      forkedFromRemote: remoteRepo.getBasePath(),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const subcollections = ['branches', 'nodes', 'tags', 'files', 'reflog', 'stashes', 'trees'];
    const CHUNK_SIZE = 400;

    for (const sub of subcollections) {
      const snapshot = await sourceRef.collection(sub).get();
      let i = 0;
      while (i < snapshot.size) {
        const batch = this.db.batch();
        const chunk = snapshot.docs.slice(i, i + CHUNK_SIZE);
        for (const d of chunk) {
          batch.set(newRepoRef.collection(sub).doc(d.id), d.data());
        }
        await batch.commit();
        i += CHUNK_SIZE;
      }
    }
    const repo = new Repository(this.db, `${this.userBasePath}/repositories/${newRepoId}`);
    if (this.taskId) repo.setTaskId(this.taskId);
    return repo;
  }
}
