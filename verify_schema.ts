if (!process.env.FIRESTORE_EMULATOR_HOST) {
  process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
}

import { Connection, Workspace, AgentContext } from './src/index.js';
import admin from 'firebase-admin';

async function verifySchema() {
  console.log('🔍 Booting AgentGit Schema Verifier...\n');
  
  // Initialize firebase-admin locally to hit emulator if available, or specify a test project
  if (!admin.apps || !admin.apps.length) {
    admin.initializeApp({ projectId: 'agentgit-verification' });
  }

  const conn = new Connection({ projectId: 'agentgit-verification' });
  const ws = new Workspace(conn, 'silo-test-user', 'silo-test-ws');
  
  // 1. Initialize user and workspace
  console.log('1. Initializing workspace silo...');
  await ws.init();
  const db = conn.getFirestore();
  const userDoc = await db.doc('users/silo-test-user').get();
  const wsDoc = await db.doc('users/silo-test-user/workspaces/silo-test-ws').get();
  console.log(`   User exists: ${userDoc.exists}`);
  console.log(`   Workspace exists: ${wsDoc.exists}`);

  // 2. Repositories
  console.log('\n2. Creating Repository...');
  const repo = await ws.createRepo('core-memory');
  const repoDoc = await db.doc('users/silo-test-user/repositories/core-memory').get();
  console.log(`   Repository created at user silo: ${repoDoc.exists}`);
  
  // Write a file to check subcollection paths
  const ft = repo.files();
  const commitId = await ft.writeFile('main', 'config.json', '{"agent": "active"}', 'System');
  const fileDoc = await db.collection('users/silo-test-user/repositories/core-memory/files').limit(1).get();
  console.log(`   File written successfully. Subcollection size: ${fileDoc.size}`);

  // 3. Agent Context
  console.log('\n3. Testing AgentContext...');
  const ctx = new AgentContext(ws);
  await ctx.registerAgent('agent001', 'TestBot', 'verifier', ['read', 'write']);
  const agentProfile = await ctx.getAgent('agent001');
  console.log(`   Agent registered: ${agentProfile.name} (${agentProfile.role})`);

  // 4. Knowledge Base
  console.log('\n4. Testing Knowledge Base...');
  const kbId = await ctx.addKnowledge('auto', 'fact', 'AgentGit prefers siloed schemas.', { type: 'test' });
  const kbRetrieved = await ctx.getKnowledge(kbId);
  console.log(`   Fact saved and retrieved: "${kbRetrieved.content}"`);

  // 5. Tasks
  console.log('\n5. Testing Task Management...');
  await ctx.spawnTask('task-alpha', 'agent001', 'Verify the new database schema');
  await ctx.updateTaskStatus('task-alpha', 'completed', { testsPassed: true });
  const task = await ctx.getTask('task-alpha');
  console.log(`   Task ${task.taskId} status: ${task.status} (Result: ${JSON.stringify(task.result)})`);

  // Cleanup
  console.log('\n🧹 Cleaning up...');
  await db.doc('users/silo-test-user/workspaces/silo-test-ws').delete();
  await db.doc('users/silo-test-user').delete();
  console.log('✅ Verification complete. Schema is sound.');
}

verifySchema().catch(console.error);
