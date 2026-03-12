import * as os from 'os';
import admin from 'firebase-admin';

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
    'gpt-4o': { input: 0.005, output: 0.015 },
    'claude-3-5-sonnet': { input: 0.003, output: 0.015 },
    'default': { input: 0.01, output: 0.03 }
  };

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
  static estimateCost(usage: { promptTokens: number; completionTokens: number; modelId?: string }): number {
    const model = usage.modelId || 'default';
    const rates = this.PRICING[model] || this.PRICING['default']!;
    return (usage.promptTokens / 1000) * rates.input + (usage.completionTokens / 1000) * rates.output;
  }

  /**
   * Persists usage data to the repository's telemetry collection.
   */
  static async recordUsage(db: admin.firestore.Firestore, basePath: string, agentId: string, usage: { promptTokens: number; completionTokens: number; modelId?: string }, taskId?: string) {
    const telemetryCol = db.collection(`${basePath}/telemetry`);
    const cost = this.estimateCost(usage);
    
    await telemetryCol.add({
      agentId,
      taskId: taskId || null,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.promptTokens + usage.completionTokens,
      modelId: usage.modelId || 'default',
      cost,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      environment: this.capture()
    });
  }

  /**
   * Retrieves aggregate telemetry stats.
   */
  static async getStats(db: admin.firestore.Firestore, basePath: string, agentId?: string, taskId?: string): Promise<{ totalCommits: number; totalTokens: number; totalCost: number }> {
    let q: admin.firestore.Query = db.collection(`${basePath}/telemetry`);
    if (agentId) q = q.where('agentId', '==', agentId);
    if (taskId) q = q.where('taskId', '==', taskId);

    const snap = await q.get();
    let totalTokens = 0;
    let totalCost = 0;
    
    snap.docs.forEach(doc => {
      const data = doc.data();
      totalTokens += data.totalTokens || 0;
      totalCost += data.cost || 0;
    });

    return {
      totalCommits: snap.size,
      totalTokens,
      totalCost
    };
  }

  /**
   * Generates a usage report string.
   */
  static getReport(stats: { totalCommits: number; totalTokens: number; totalCost: number }): string {
    return `
=== AgentGit Usage Report ===
Total Commits: ${stats.totalCommits}
Total Tokens:  ${stats.totalTokens.toLocaleString()}
Estimated Cost: $${stats.totalCost.toFixed(4)}
=============================
    `.trim();
  }
}
