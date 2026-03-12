import type * as admin from 'firebase-admin';

/**
 * ExecuteOptions defines the reliability parameters for an agent action.
 */
export interface ExecuteOptions {
  timeoutMs?: number;
  maxRetries?: number;
  backoffMs?: number;
  concurrencyGroup?: string;
}

/**
 * ActionExecutor manages the lifecycle of agent-initiated repository actions.
 * It provides concurrency limiting, retries, and timeout protection.
 * 
 * Inspired by production-grade hardening in openclaw-marie.
 */
export class ActionExecutor {
  private static activeOperations = new Map<string, number>();
  private static MAX_CONCURRENCY = 5; // Operations per group

  /**
   * Execute an async task with retries and timeout protection.
   */
  async execute<T>(
    taskId: string,
    operation: () => Promise<T>,
    options: ExecuteOptions = {}
  ): Promise<T> {
    const {
      timeoutMs = 30000,
      maxRetries = 3,
      backoffMs = 500,
      concurrencyGroup = 'default'
    } = options;

    let attempts = 0;
    
    while (attempts < maxRetries) {
      try {
        return await this.withConcurrency(concurrencyGroup, () => 
          this.withTimeout(taskId, operation(), timeoutMs)
        );
      } catch (err: any) {
        attempts++;
        const isRetryable = this.isRetryableError(err);
        
        if (attempts >= maxRetries || !isRetryable) {
          console.error(`[ActionExecutor] Task ${taskId} failed permanently after ${attempts} attempts:`, err);
          throw err;
        }

        const delay = backoffMs * Math.pow(2, attempts - 1);
        console.warn(`[ActionExecutor] Task ${taskId} retrying (${attempts}/${maxRetries}) in ${delay}ms...`);
        await new Promise(r => setTimeout(r, delay));
      }
    }
    throw new Error(`[ActionExecutor] Task ${taskId} failed after max retries`);
  }

  private async withConcurrency<T>(group: string, op: () => Promise<T>): Promise<T> {
    while ((ActionExecutor.activeOperations.get(group) || 0) >= ActionExecutor.MAX_CONCURRENCY) {
      await new Promise(r => setTimeout(r, 100)); // Simple polling wait
    }

    const current = ActionExecutor.activeOperations.get(group) || 0;
    ActionExecutor.activeOperations.set(group, current + 1);

    try {
      return await op();
    } finally {
      const remaining = (ActionExecutor.activeOperations.get(group) || 1) - 1;
      ActionExecutor.activeOperations.set(group, remaining);
    }
  }

  private async withTimeout<T>(id: string, promise: Promise<T>, ms: number): Promise<T> {
    const timeout = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(`[ActionExecutor] Task ${id} timed out after ${ms}ms`)), ms);
    });
    return Promise.race([promise, timeout]);
  }

  private isRetryableError(err: any): boolean {
    const message = err.message || String(err);
    return (
      message.includes('ABORTED') || 
      message.includes('CONTENTION') || 
      message.includes('deadline exceeded') ||
      message.includes('SQLITE_BUSY') || // Mirroring inspiration
      err.code === 10 || // ABORTED
      err.code === 4 // DEADLINE_EXCEEDED
    );
  }
}

export const executor = new ActionExecutor();
