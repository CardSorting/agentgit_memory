import admin from 'firebase-admin';
import { Connection } from './connection.js';
import { Workspace } from './workspace.js';
import { AgentGitError } from './errors.js';

export interface AgentProfile {
  agentId: string;
  name: string;
  role: string;
  permissions: string[];
  createdAt: admin.firestore.Timestamp;
  lastActive: admin.firestore.Timestamp;
}

export interface KnowledgeBaseItem {
  itemId: string;
  type: 'fact' | 'vector' | 'rule';
  content: string;
  metadata?: Record<string, any>;
  createdAt: admin.firestore.Timestamp;
}

export interface TaskItem {
  taskId: string;
  agentId: string;
  status: 'pending' | 'active' | 'completed' | 'failed';
  description: string;
  result?: any;
  createdAt: admin.firestore.Timestamp;
  updatedAt: admin.firestore.Timestamp;
}

/**
 * AgentContext provides access to the user-specific subcollections:
 * - agents/{agentId}
 * - knowledge_bases/{kbId}
 * - tasks/{taskId}
 */
export class AgentContext {
  private db: admin.firestore.Firestore;
  readonly userId: string;

  constructor(workspace: Workspace) {
    this.db = workspace['db']; // Using standard initialization pattern, assumes Workspace was passed
    this.userId = workspace.userId;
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

  // ─── KNOWLEDGE BASES ───
  private get kbCol() {
    return this.db.collection(`${this.basePath}/knowledge_bases`);
  }

  async addKnowledge(kbId: string, type: 'fact' | 'vector' | 'rule', content: string, metadata?: Record<string, any>): Promise<string> {
    const kbRef = kbId === 'auto' ? this.kbCol.doc() : this.kbCol.doc(kbId);
    
    await kbRef.set({
      itemId: kbRef.id,
      type,
      content,
      metadata,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    
    return kbRef.id;
  }

  async getKnowledge(kbId: string): Promise<KnowledgeBaseItem> {
    const doc = await this.kbCol.doc(kbId).get();
    if (!doc.exists) throw new AgentGitError(`KB Item ${kbId} not found`, 'FILE_NOT_FOUND');
    return doc.data() as KnowledgeBaseItem;
  }

  async queryKnowledge(type: 'fact' | 'vector' | 'rule', limit: number = 10): Promise<KnowledgeBaseItem[]> {
    const snapshot = await this.kbCol.where('type', '==', type).limit(limit).get();
    return snapshot.docs.map(doc => doc.data() as KnowledgeBaseItem);
  }

  // ─── TASKS ───
  private get tasksCol() {
    return this.db.collection(`${this.basePath}/tasks`);
  }

  async spawnTask(taskId: string, agentId: string, description: string): Promise<void> {
    const ref = this.tasksCol.doc(taskId);
    await ref.set({
      taskId,
      agentId,
      status: 'pending',
      description,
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
}
