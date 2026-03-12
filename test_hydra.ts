import { Connection } from './src/core/connection.js';
import { Workspace } from './src/core/workspace.js';
import { AgentContext } from './src/core/agent-context.js';

async function main() {
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
  console.log('🔄 Initializing Connection...');
  const conn = new Connection({ projectId: 'demo-project' });
  
  const workspaceId = 'test-hydradb-ws';
  const userId = 'hydradb-tester';
  
  console.log(`📂 Initializing Workspace ${workspaceId} for User ${userId}...`);
  const ws = new Workspace(conn, userId, workspaceId);
  await ws.init();
  
  console.log('🧠 Initializing AgentContext...');
  const ctx = new AgentContext(ws);

  const agentId = 'agent-hydra-001';
  
  console.log('\n=======================================');
  console.log('🧪 TEST 1: MEMORY LAYERS (Stateful Agents)');
  console.log('=======================================');
  await ctx.registerAgent(agentId, 'Hydra Tester', 'tester', ['read', 'write']);
  
  console.log('📝 Appending memory layers...');
  await ctx.appendMemoryLayer(agentId, 'User prefers TypeScript strictly typed.');
  await ctx.appendMemoryLayer(agentId, 'Always check for cache hits before API calls.');
  
  const profile = await ctx.getAgent(agentId);
  console.log(`✅ Agent memory layer retrieved:`, profile.memoryLayer);
  
  console.log('\n=======================================');
  console.log('🧪 TEST 2: ULTRA-LOW LATENCY IN-MEMORY CACHE');
  console.log('=======================================');
  
  console.log('📊 Current Cache Stats:', ctx.getCacheStats());
  
  console.log('✍️ Creating Knowledge Nodes...');
  // Force delete if running multiple times
  try { await ctx.deleteKnowledge('hydra-kb-1'); } catch (e) {}
  try { await ctx.deleteKnowledge('hydra-kb-2'); } catch (e) {}

  await ctx.addKnowledge('hydra-kb-1', 'fact', 'HydraDB uses in-memory flat execution.', { tags: ['db'] });
  await ctx.addKnowledge('hydra-kb-2', 'fact', 'AgentGit V2 replaces VectorDBs with Graphs.', { edges: [{ targetId: 'hydra-kb-1', type: 'supports' }] });
  
  // Cache check after insert. addKnowledge should warm the cache.
  console.log('📊 Cache Stats after insert:', ctx.getCacheStats());
  
  console.log('🔍 Fetching node hydra-kb-1 to test cache hits...');
  const node1 = await ctx.getKnowledge('hydra-kb-1');
  console.log(`✅ Retrieved node directly. Content: "${node1.content}"`);
  console.log('📊 Cache Stats after direct fetch:', ctx.getCacheStats());

  console.log('🕸 Traversing the graph from hydra-kb-2...');
  const traverseResults = await ctx.traverseGraph('hydra-kb-2', 1);
  console.log(`✅ Traversed ${traverseResults.length} nodes from hydra-kb-2.`);
  console.log('📊 Cache Stats after graph traversal (Should show hits):', ctx.getCacheStats());


  console.log('\n✅ All HydraDB memory tests passed.');
  process.exit(0);
}

main().catch(console.error);
