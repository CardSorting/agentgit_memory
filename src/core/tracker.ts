import * as os from 'os';
import admin from 'firebase-admin';
import { LRUCache } from './lru-cache.js';

export interface EnvironmentMetadata {
  osName: string;
  osVersion: string;
  osArch: string;
  hostName: string;
  nodeVersion: string;
  timestamp: string;
}

export class EnvironmentTracker {
  private static PRICING: Record<string, { input: number; output: number }> = {
    'tier-high': { input: 0.01, output: 0.03 },
    'tier-medium': { input: 0.003, output: 0.015 },
    'tier-low': { input: 0.0005, output: 0.0015 },
    'default': { input: 0.002, output: 0.008 }
  };

  private static DEFAULT_TASK_BUDGET = 5.0; // $5.00 default budget per task
  private static trackerCache = new LRUCache<string, any>(100);

  /**
   * Captures the current system and process environment metadata.
   */
  static capture(): EnvironmentMetadata {
    return {
      osName: os.platform(),
      osVersion: os.release(),
      osArch: os.arch(),
      hostName: os.hostname(),
      nodeVersion: process.version,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Configure model pricing rates.
   */
  static setPricing(modelId: string, rates: { input: number; output: number }) {
    this.PRICING[modelId] = rates;
  }

  /**
   * Estimates cost for a given usage.
   */
  static estimateCost(usage: { promptTokens: number; completionTokens: number; modelId?: string; pricingTier?: string }): number {
    const tier = usage.pricingTier || usage.modelId || 'default';
    const rates = this.PRICING[tier] || this.PRICING['default']!;
    return (usage.promptTokens / 1000) * rates.input + (usage.completionTokens / 1000) * rates.output;
  }

  /**
   * Persists usage data to the repository's telemetry collection and updates O(1) aggregates.
   */
  static async recordUsage(db: admin.firestore.Firestore, basePath: string, agentId: string, usage: { promptTokens: number; completionTokens: number; modelId?: string }, taskId?: string) {
    const telemetryCol = db.collection(`${basePath}/telemetry`);
    const aggregateCol = db.collection(`${basePath}/telemetry_aggregates`);
    const cost = this.estimateCost(usage);
    const tokens = usage.promptTokens + usage.completionTokens;
    
    // Batch the individual record and the aggregate increments
    const batch = db.batch();
    
    // 1. Detailed Audit Record
    const recordRef = telemetryCol.doc();
    batch.set(recordRef, {
      agentId,
      taskId: taskId || null,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: tokens,
      modelId: usage.modelId || 'default',
      cost,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      environment: this.capture()
    });

    // 2. Global Aggregates
    const globalRef = aggregateCol.doc('global');
    batch.set(globalRef, {
      totalCommits: admin.firestore.FieldValue.increment(1),
      totalTokens: admin.firestore.FieldValue.increment(tokens),
      totalCost: admin.firestore.FieldValue.increment(cost)
    }, { merge: true });

    // 3. Agent Aggregates
    const agentRef = aggregateCol.doc(`agent_${agentId}`);
    batch.set(agentRef, {
      agentId,
      totalCommits: admin.firestore.FieldValue.increment(1),
      totalTokens: admin.firestore.FieldValue.increment(tokens),
      totalCost: admin.firestore.FieldValue.increment(cost)
    }, { merge: true });

    // 4. Task Aggregates
    if (taskId) {
      const taskRef = aggregateCol.doc(`task_${taskId}`);
      batch.set(taskRef, {
        taskId,
        totalCommits: admin.firestore.FieldValue.increment(1),
        totalTokens: admin.firestore.FieldValue.increment(tokens),
        totalCost: admin.firestore.FieldValue.increment(cost)
      }, { merge: true });
    }

    await batch.commit();

    // Invalidate caches so the next read sees the increment
    this.trackerCache.delete('global');
    this.trackerCache.delete(`agent_${agentId}`);
    if (taskId) this.trackerCache.delete(`task_${taskId}`);
  }

  /**
   * Retrieves aggregate telemetry stats.
   * Optimized to read from pre-computed aggregate documents (O(1)).
   */
  static async getStats(db: admin.firestore.Firestore, basePath: string, agentId?: string, taskId?: string): Promise<{ totalCommits: number; totalTokens: number; totalCost: number }> {
    const aggregateCol = db.collection(`${basePath}/telemetry_aggregates`);
    let docId = 'global';
    
    if (taskId) docId = `task_${taskId}`;
    else if (agentId) docId = `agent_${agentId}`;

    const cached = this.trackerCache.get(docId);
    if (cached) return cached;

    const snap = await aggregateCol.doc(docId).get();
    if (!snap.exists) {
      return { totalCommits: 0, totalTokens: 0, totalCost: 0 };
    }

    const data = snap.data()!;
    const statsObj = {
      totalCommits: data.totalCommits || 0,
      totalTokens: data.totalTokens || 0,
      totalCost: data.totalCost || 0
    };
    this.trackerCache.set(docId, statsObj);
    return statsObj;
  }

  /**
   * Generates a usage report string with efficiency metrics and budget status.
   */
  static getReport(stats: { totalCommits: number; totalTokens: number; totalCost: number }, budget: number = EnvironmentTracker.DEFAULT_TASK_BUDGET): string {
    const status = stats.totalCost > budget ? '⚠️ OVER BUDGET' : '✅ WITHIN BUDGET';
    const efficiency = stats.totalCommits > 0 ? (stats.totalTokens / stats.totalCommits).toFixed(0) : '0';
    
    return `
=== AgentGit Usage Report ===
Status:         ${status}
Total Commits:  ${stats.totalCommits}
Total Tokens:   ${stats.totalTokens.toLocaleString()}
Estimated Cost: $${stats.totalCost.toFixed(4)}
Budget Limit:   $${budget.toFixed(2)}
-----------------------------
Avg Tokens/Commit: ${efficiency}
=============================
    `.trim();
  }

  /**
   * Calculates the dynamic budget for a specific task based on its complexity.
   */
  static async getTaskBudget(db: admin.firestore.Firestore, basePath: string, taskId: string): Promise<number> {
    const cached = this.trackerCache.get(`budget_${taskId}`);
    if (cached) return cached;
    
    const taskDoc = await db.collection(`${basePath}/tasks`).doc(taskId).get();
    if (!taskDoc.exists) return this.DEFAULT_TASK_BUDGET;
    const complexity = taskDoc.data()?.complexity || 1.0;
    const limit = this.DEFAULT_TASK_BUDGET * complexity;
    this.trackerCache.set(`budget_${taskId}`, limit);
    return limit;
  }

  /**
   * Checks if a task has exceeded its budget.
   * Now dynamic: Limit = DEFAULT_TASK_BUDGET * Task.Complexity
   */
  static async isOverBudget(db: admin.firestore.Firestore, basePath: string, taskId: string): Promise<boolean> {
    const limit = await this.getTaskBudget(db, basePath, taskId);
    const stats = await this.getStats(db, basePath, undefined, taskId);
    return stats.totalCost > limit;
  }
}

export interface TelemetryPayload {
  agentId: string;
  usage: { promptTokens: number; completionTokens: number; modelId?: string };
  taskId?: string;
}

/**
 * Background queue for async telemetry offloading to ensure commit hot-path remains unblocked.
 * 
 * Batches telemetry requests and periodically persists them to Firestore.
 */
export class AsyncTelemetryQueue {
  private queue: Array<{ payload: TelemetryPayload; db: admin.firestore.Firestore; basePath: string }> = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private isFlushing = false;
  
  constructor(
    private maxBatchSize: number = 10,
    private flushIntervalMs: number = 2000
  ) {}

  enqueue(db: admin.firestore.Firestore, basePath: string, payload: TelemetryPayload) {
    this.queue.push({ payload, db, basePath });
    if (this.queue.length >= this.maxBatchSize && !this.isFlushing) {
      this.flush();
    } else if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => this.flush(), this.flushIntervalMs);
    }
  }

  async flush(): Promise<void> {
    if (this.queue.length === 0 || this.isFlushing) return;
    this.isFlushing = true;

    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    const batchToProcess = this.queue.splice(0, this.maxBatchSize);
    
    try {
      // Process in parallel using Promise.allSettled
      await Promise.allSettled(
        batchToProcess.map(({ payload, db, basePath }) => 
          EnvironmentTracker.recordUsage(db, basePath, payload.agentId, payload.usage, payload.taskId)
        )
      );
    } catch (err) {
      console.error('[AsyncTelemetryQueue] Batch flush failed:', err);
    } finally {
      this.isFlushing = false;
      // If items accumulated while flushing, trigger next flush
      if (this.queue.length > 0 && !this.flushTimer) {
        this.flushTimer = setTimeout(() => this.flush(), this.flushIntervalMs);
      }
    }
  }
  
  /**
   * Immediately drains all items in the queue.
   */
  async drain(): Promise<void> {
    while (this.queue.length > 0 || this.isFlushing) {
      if (this.isFlushing) {
        await new Promise(r => setTimeout(r, 50));
      } else {
        await this.flush();
      }
    }
  }

  get stats() {
    return {
      pending: this.queue.length,
      isFlushing: this.isFlushing
    };
  }
}

export const telemetryQueue = new AsyncTelemetryQueue();
