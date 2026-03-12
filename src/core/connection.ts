import * as admin from 'firebase-admin';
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
      if (!admin.apps.length) {
        const options: admin.AppOptions = {
          credential: config?.credential ? admin.credential.cert(config.credential) : admin.credential.applicationDefault()
        };
        if (config?.projectId) {
          options.projectId = config.projectId;
        }
        admin.initializeApp(options);
      }
      this.db = admin.firestore();
      if (config?.databaseId) {
        // this.db = admin.firestore(config.databaseId); 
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
