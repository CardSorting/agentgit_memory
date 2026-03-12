export class TaskMutex {
  private static locks = new Map<string, Promise<void>>();

  /**
   * Acquires a lock for a specific key (e.g., branch or task ID) and executes
   * the provided function exclusively, inspired by Cline's TaskState mutex.
   * This is critical for preventing parallel agents from corrupting file trees.
   */
  static async runExclusive<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) || Promise.resolve();
    
    // Create a new promise for the current operation
    let release: () => void;
    const current = new Promise<void>(resolve => {
      release = resolve;
    });

    // Update the lock map, chaining off the previous lock
    this.locks.set(key, previous.then(() => current));

    try {
      // Wait for the previous operation to complete
      await previous;
      // Execute the actual function
      return await fn();
    } finally {
      // Release the lock
      if (this.locks.get(key) === current) {
        this.locks.delete(key);
      }
      release!();
    }
  }
}
