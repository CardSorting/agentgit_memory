import { Connection } from './connection.js';
import { AgentGitError } from './errors.js';
import { Repository } from './repository.js';
import { executor } from './executor.js';
import * as admin from 'firebase-admin';

export interface WorkspaceInfo {
  userId: string;
  projectId: string;
  createdAt: admin.firestore.Timestamp;
}

/**
 * Workspace scopes all AgentGit operations to a specific user and project.
 * Firestore path: users/{userId}/projects/{projectId}/repos/...
 */
export class Workspace {
  private db: admin.firestore.Firestore;
  readonly userId: string;
  readonly projectId: string;

  constructor(connection: Connection, userId: string, projectId: string, private taskId?: string) {
    if (!userId || !userId.trim()) {
      throw new AgentGitError('userId is required', 'INVALID_USER_ID');
    }
    if (!projectId || !projectId.trim()) {
      throw new AgentGitError('projectId is required', 'INVALID_PROJECT_ID');
    }
    this.db = connection.getFirestore();
    this.userId = userId.trim();
    this.projectId = projectId.trim();
  }

  /** Base Firestore path for this workspace */
  get basePath(): string {
    return `users/${this.userId}/projects/${this.projectId}`;
  }

  private get reposCol() {
    return this.db.collection(`${this.basePath}/repos`);
  }

  private get projectRef() {
    return this.db.doc(`users/${this.userId}/projects/${this.projectId}`);
  }

  private get userRef() {
    return this.db.doc(`users/${this.userId}`);
  }

  /**
   * Initialize the workspace in Firestore, creating user and project docs if they
   * don't exist.
   */
  async init(): Promise<void> {
    await executor.execute(`workspace:init:${this.userId}:${this.projectId}`, async () => {
      const userDoc = await this.userRef.get();
      if (!userDoc.exists) {
        await this.userRef.set({
          userId: this.userId,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
      const projectDoc = await this.projectRef.get();
      if (!projectDoc.exists) {
        await this.projectRef.set({
          projectId: this.projectId,
          userId: this.userId,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    });
  }

  /**
   * Create a new repository in this workspace and return a Repository handle.
   */
  async createRepo(repoId: string, defaultBranch: string = 'main'): Promise<Repository> {
    return executor.execute(`repo:create:${repoId}`, async () => {
      const repoRef = this.reposCol.doc(repoId);
      const existing = await repoRef.get();
      if (existing.exists) {
        throw new AgentGitError(`Repository '${repoId}' already exists in this workspace`, 'REPO_EXISTS');
      }
      await repoRef.set({
        repoId,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        defaultBranch,
      });

      const repo = new Repository(this.db, `${this.basePath}/repos/${repoId}`);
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
    const repo = new Repository(this.db, `${this.basePath}/repos/${repoId}`);
    if (this.taskId) repo.setTaskId(this.taskId);
    return repo;
  }

  /**
   * List all repositories in this workspace.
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
    const subcollections = ['branches', 'nodes', 'tags', 'files', 'reflog', 'stashes'];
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
      const subcollections = ['branches', 'nodes', 'tags', 'files', 'reflog', 'stashes'];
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

      const repo = new Repository(this.db, `${this.basePath}/repos/${newRepoId}`);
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
      
      // Deep copy nodes AND files from local to remote that are missing
      const history = await localRepo.history(branch, 100);
      const remoteDb = remoteRepo.getDb();
      const remoteNodesCol = remoteDb.collection(`${remoteRepo.getBasePath()}/nodes`);
      const remoteFilesCol = remoteDb.collection(`${remoteRepo.getBasePath()}/files`);

      // Collect all file IDs in the history to sync
      const fileIdsToSync = new Set<string>();
      const nodesToSync: any[] = [];

      for (const node of history) {
        nodesToSync.push(node);
        const tree = node.tree || node.data?.tree || {};
        Object.values(tree).forEach(fid => fileIdsToSync.add(fid as string));
      }

      // Sync Nodes
      const CHUNK_SIZE = 400;
      let i = 0;
      while (i < nodesToSync.length) {
        const batch = remoteDb.batch();
        const chunk = nodesToSync.slice(i, i + CHUNK_SIZE);
        for (const node of chunk) {
          batch.set(remoteNodesCol.doc(node.id), node);
        }
        await batch.commit();
        i += CHUNK_SIZE;
      }

      // Sync Files (Blobs)
      const fileIdsArray = Array.from(fileIdsToSync);
      let j = 0;
      while (j < fileIdsArray.length) {
        const batch = remoteDb.batch();
        const chunk = fileIdsArray.slice(j, j + CHUNK_SIZE);
        for (const fid of chunk) {
          const fileDoc = await localRepo.getDb().doc(`${localRepo.getBasePath()}/files/${fid}`).get();
          if (fileDoc.exists) {
            batch.set(remoteFilesCol.doc(fid), fileDoc.data()!);
          }
        }
        await batch.commit();
        j += CHUNK_SIZE;
      }

      // Update remote branch head
      const remoteBranches = remoteRepo.getDb().collection(`${remoteRepo.getBasePath()}/branches`);
      const remoteBranchDoc = await remoteBranches.doc(branch).get();
      if (remoteBranchDoc.exists) {
        await remoteBranches.doc(branch).update({ head: localHead });
      } else {
        await remoteBranches.doc(branch).set({
          name: branch, head: localHead,
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
      }
    });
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
      forkedFromRemote: remoteRepo.getBasePath(),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const subcollections = ['branches', 'nodes', 'tags', 'files', 'reflog', 'stashes'];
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
    const repo = new Repository(this.db, `${this.basePath}/repos/${newRepoId}`);
    if (this.taskId) repo.setTaskId(this.taskId);
    return repo;
  }
}
