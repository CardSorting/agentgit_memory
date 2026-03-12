import * as os from 'os';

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
