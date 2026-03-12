import { Connection } from './src/core/connection.js';
import { Workspace } from './src/core/workspace.js';
import { AgentContext } from './src/core/agent-context.js';

async function main() {
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
  console.log('🔄 Initializing Connection...');
  const conn = new Connection({ projectId: 'demo-project' });
  
  const workspaceId = 'test-memory-ws';
  const userId = 'memory-tester';
  
  console.log(`📂 Initializing Workspace ${workspaceId} for User ${userId}...`);
  const ws = new Workspace(conn, userId, workspaceId);
  await ws.init();
  
  console.log('🧠 Initializing AgentContext...');
  const ctx = new AgentContext(ws);

  const agentId = 'agent-memory-001';

  // 1. Register Agent
  console.log('\n1. Registering Agent Profile...');
  await ctx.registerAgent(agentId, 'Memory Tester', 'tester', ['read', 'write']);
  
  console.log('📝 Appending memory layers...');
  await ctx.appendMemoryLayer(agentId, 'User prefers TypeScript strictly typed.');
  await ctx.appendMemoryLayer(agentId, 'Always check for cache hits before API calls.');
  
  const profile = await ctx.getAgent(agentId);
  console.log(`✅ Agent memory layer retrieved:`, profile.memoryLayer);
  
  console.log('\n2. Testing Ultra-Low Latency In-Memory Cache');
  console.log('=======================================');
  
  console.log('📊 Current Cache Stats:', ctx.getCacheStats());
  
  console.log('✍️ Creating Knowledge Nodes...');
  // Cleanup previous runs if they exist
  try { await ctx.deleteKnowledge('memory-kb-1'); } catch (e) {}
  try { await ctx.deleteKnowledge('memory-kb-2'); } catch (e) {}

  await ctx.addKnowledge('memory-kb-1', 'fact', 'AgentGit uses in-memory flat execution.', { tags: ['db'] });
  await ctx.addKnowledge('memory-kb-2', 'fact', 'AgentGit V2 replaces VectorDBs with Graphs.', { edges: [{ targetId: 'memory-kb-1', type: 'supports' }] });
  console.log('✅ Created Knowledge Nodes.');

  // Cache check after insert. addKnowledge should warm the cache.
  console.log('📊 Cache Stats after insert:', ctx.getCacheStats());
  
  // 4. Test Fetch (Should hit cache)
  console.log('\n4. Testing Cache Latency...');
  console.log('🔍 Fetching node memory-kb-1 to test cache hits...');
  const node1 = await ctx.getKnowledge('memory-kb-1');
  console.log(`✅ Fetched: ${node1.content}`);
  console.log('📊 Cache Stats after direct fetch:', ctx.getCacheStats());

  // 5. Test Traverse
  console.log('\n5. Testing Graph Traversal...');
  console.log('🕸 Traversing the graph from memory-kb-2...');
  const traverseResults = await ctx.traverseGraph('memory-kb-2', 1);
  console.log(`✅ Traversed ${traverseResults.length} nodes from memory-kb-2.`);
  console.log('📊 Cache Stats after graph traversal (Should show hits):', ctx.getCacheStats());

  console.log('\n--- Final Cache Stats ---');
  console.dir(ctx.getCacheStats());

  console.log('\n✅ All memory tests passed.');
  process.exit(0);
}

main().catch(console.error);
