import * as admin from 'firebase-admin';
import { Repository } from './repository.js';

/**
 * FirestorePool manages shared instances of Firestore and Repositories.
 * This prevents resource leak and ensuring consistent connection state for an agent.
 */
export class FirestorePool {
  private static connections = new Map<string, admin.firestore.Firestore>();
  private static repos = new Map<string, Repository>();

  /**
   * Get or create a Firestore instance for a project.
   */
  static getDb(config: admin.ServiceAccount | { projectId: string }): admin.firestore.Firestore {
    const key = (config as any).projectId || 'default';
    if (!this.connections.has(key)) {
      // Initialize app if not already done
      let app: admin.app.App;
      try {
        app = admin.app(key);
      } catch {
        app = admin.initializeApp(config, key);
      }
      this.connections.set(key, admin.firestore(app));
    }
    return this.connections.get(key)!;
  }

  /**
   * Get or create a Repository instance to ensure agents share the same state object.
   */
  static getRepo(db: admin.firestore.Firestore, userId: string, projectId: string, repoId: string): Repository {
    const key = `${userId}:${projectId}:${repoId}`;
    if (!this.repos.has(key)) {
      const basePath = `users/${userId}/projects/${projectId}/repos/${repoId}`;
      this.repos.set(key, new Repository(db, basePath));
    }
    return this.repos.get(key)!;
  }

  static clear() {
    this.connections.clear();
    this.repos.clear();
  }
}
