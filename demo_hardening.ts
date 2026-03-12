import { Connection } from './src/core/connection.js';
import { Workspace } from './src/core/workspace.js';
import { FirestorePool } from './src/core/pool.js';
import { executor } from './src/core/executor.js';

/**
 * PRODUCTION HARDENING DEMO
 * 
 * Demonstrates:
 * 1. FirestorePool for resource management.
 * 2. ActionExecutor for concurrency limiting and safety.
 * 3. High-concurrency "Hammer Test" on a single repo.
 */
async function demo() {
  console.log('--- AgentGit: Production Hardening Demo ---');

  const connection = new Connection();
  const db = FirestorePool.getDb({ projectId: 'agentgit-demo' });
  
  const aliceWs = new Workspace(connection, 'alice', 'hardening-test');
  await aliceWs.init();

  // 1. Get Repo via Pool (ensures shared instance)
  const repo = FirestorePool.getRepo(db, 'alice', 'hardening-test', 'hardened-core');
  console.log('Repository initialized via FirestorePool.');

  await aliceWs.createRepo('hardened-core');
  
  // 2. Hammer Test: Launching 10 concurrent commits
  // The ActionExecutor will limit these to 5 at a time (MAX_CONCURRENCY).
  console.log('\nLaunching 10 concurrent commit actions (Concurrency Limit Test)...');
  
  const tasks = Array.from({ length: 10 }).map((_, i) => {
    return repo.commit('main', { val: i }, 'agent-007', `Concurrent Commit #${i}`);
  });

  try {
    const results = await Promise.all(tasks);
    console.log(`Successfully executed ${results.length} concurrent commits.`);
  } catch (err) {
    console.error('Hammer test failed:', err);
  }

  // 3. Verifying Reflog
  const reflog = await repo.getRefLog('main');
  console.log(`\nReflog count: ${reflog.length} (Expected: 11 including default branch init)`);

  // 4. Timeout Demo
  console.log('\nTesting ActionExecutor Timeout (Simulated long task)...');
  try {
    await executor.execute('slow-task', async () => {
      await new Promise(r => setTimeout(r, 40000)); // 40s (Exceeds 30s limit)
    }, { timeoutMs: 1000 }); // Setting very low timeout for demo
  } catch (err: any) {
    console.log('Caught expected timeout:', err.message);
  }

  console.log('\n--- Demo Complete ---');
  process.exit(0);
}

demo().catch(console.error);
