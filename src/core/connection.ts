import admin from 'firebase-admin';
import { AgentGitError } from './errors.js';

export interface AgentGitConfig {
  projectId: string;
  databaseId?: string;
  credential?: admin.ServiceAccount | string;
}

export class Connection {
  private db: admin.firestore.Firestore;

  constructor(config?: AgentGitConfig) {
    try {
      if (!admin.apps || !admin.apps.length) {
        const options: admin.AppOptions = {
          credential: config?.credential ? admin.credential.cert(config.credential) : admin.credential.applicationDefault()
        };
        if (config?.projectId) {
          options.projectId = config.projectId;
        }
        admin.initializeApp(options);
      }
      
      const app = admin.app();
      // Ensure the Firestore instance also knows about the project/database
      this.db = admin.firestore(app);
      
      if (config?.databaseId) {
        // Map to specific database if the SDK version allows it via this pattern
        // @ts-ignore
        if (typeof this.db.databaseId !== 'undefined') this.db.databaseId = config.databaseId;
      }
    } catch (error) {
      throw new AgentGitError(`Failed to initialize Firebase Connection: ${(error as Error).message}`, 'CONNECTION_FAILED');
    }
  }

  getFirestore() {
    if (!this.db) {
      throw new AgentGitError('Firestore not initialized', 'DB_NOT_READY');
    }
    return this.db;
  }
}
