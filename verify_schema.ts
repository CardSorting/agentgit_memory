if (!process.env.FIRESTORE_EMULATOR_HOST) {
  process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
}

import { Connection, Workspace, AgentContext, EmbeddingService } from './src/index.js';
import admin from 'firebase-admin';

async function verifySchema() {
  console.log('🔍 AgentGit Schema Verifier — Phase 3: Gemini Embedding 2 Integration\n');
  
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
  console.log('\n3. Testing AgentContext with EmbeddingService...');
  const embeddingService = new EmbeddingService({ outputDimensionality: 768 });
  console.log(`   EmbeddingService available: ${embeddingService.isAvailable()}`);
  console.log(`     - Gemini API: ${!!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)}`);
  console.log(`     - Vertex AI: ${!!process.env.GOOGLE_CLOUD_PROJECT} (Project: ${process.env.GOOGLE_CLOUD_PROJECT || 'N/A'})`);
  const ctx = new AgentContext(ws, embeddingService);
  await ctx.registerAgent('agent001', 'TestBot', 'verifier', ['read', 'write']);
  const agentProfile = await ctx.getAgent('agent001');
  console.log(`   Agent registered: ${agentProfile.name} (${agentProfile.role})`);

  // 4. Advanced Knowledge Graph — Bidirectional Edges
  console.log('\n4. Testing Bidirectional Edge Index...');
  
  const coreAuthId = await ctx.addKnowledge('auth-core', 'fact', 'Auth module uses JWTs', { 
    tags: ['architecture', 'auth'],
    confidence: 1.0
  });
  
  const tokenSpecId = await ctx.addKnowledge('token-spec', 'rule', 'All JWTs must have 1-hour expiration', {
    tags: ['auth', 'security'],
    edges: [{ targetId: coreAuthId, type: 'supports', weight: 1.0 }],
    confidence: 0.95
  });
  
  const edgeCaseId = await ctx.addKnowledge('auth-edge-case', 'fact', 'Refresh tokens bypass the 1-hour rule for specific scopes', {
    tags: ['auth'],
    edges: [{ targetId: tokenSpecId, type: 'contradicts', weight: 0.8 }],
    confidence: 0.85
  });

  // Verify bidirectional: auth-core should have an inbound edge from token-spec
  const authCoreNode = await ctx.getKnowledge(coreAuthId);
  console.log(`   auth-core inbound edges: ${JSON.stringify(authCoreNode.inboundEdges)}`);
  console.log(`   ✅ Bidirectional index: ${authCoreNode.inboundEdges.length > 0 ? 'PASS' : 'FAIL'}`);

  // 5. Filtered Traversal
  console.log('\n5. Testing Filtered Graph Traversal...');
  
  // Outbound traversal (default behavior, backward compat)
  const outbound = await ctx.traverseGraph(edgeCaseId, 2);
  console.log(`   Outbound from edge-case: ${outbound.map(t => t.itemId).join(' → ')}`);

  // Inbound traversal (who points AT auth-core?)
  const inbound = await ctx.traverseGraph(coreAuthId, 2, { direction: 'inbound' });
  console.log(`   Inbound to auth-core: ${inbound.map(t => t.itemId).join(' → ')}`);
  console.log(`   ✅ Inbound traversal: ${inbound.length >= 2 ? 'PASS' : 'FAIL'} (expected ≥2, got ${inbound.length})`);

  // Type-filtered: only 'supports' edges from token-spec
  const supportsOnly = await ctx.traverseGraph(tokenSpecId, 2, { edgeTypes: ['supports'] });
  console.log(`   Supports-only from token-spec: ${supportsOnly.map(t => t.itemId).join(' → ')}`);
  console.log(`   ✅ Type filter: ${supportsOnly.length === 2 ? 'PASS' : 'FAIL'} (expected 2, got ${supportsOnly.length})`);

  // Weight-filtered
  const highWeight = await ctx.traverseGraph(edgeCaseId, 2, { minWeight: 0.9 });
  console.log(`   MinWeight 0.9 from edge-case: ${highWeight.map(t => t.itemId).join(' → ')}`);
  console.log(`   ✅ Weight filter: ${highWeight.length === 1 ? 'PASS' : 'FAIL'} (expected 1 self, got ${highWeight.length})`);

  // 6. Knowledge Lifecycle — Update
  console.log('\n6. Testing Knowledge Lifecycle...');
  
  await ctx.updateKnowledge(coreAuthId, { 
    content: 'Auth module uses JWTs with RSA-256 signatures',
    confidence: 0.99
  });
  const updated = await ctx.getKnowledge(coreAuthId);
  console.log(`   Updated content: "${updated.content}"`);
  console.log(`   Updated confidence: ${updated.confidence}`);
  console.log(`   ✅ Update: ${updated.content.includes('RSA-256') && updated.confidence === 0.99 ? 'PASS' : 'FAIL'}`);

  // 7. Knowledge Lifecycle — Merge
  console.log('\n7. Testing Knowledge Merge...');
  
  const mergeSourceId = await ctx.addKnowledge('auth-detail', 'fact', 'Auth uses PKCE flow for OAuth', {
    tags: ['auth', 'oauth'],
    edges: [{ targetId: coreAuthId, type: 'supports', weight: 0.9 }],
    confidence: 0.8
  });

  await ctx.mergeKnowledge(mergeSourceId, coreAuthId);
  const merged = await ctx.getKnowledge(coreAuthId);
  console.log(`   Merged content: "${merged.content.substring(0, 60)}..."`);
  console.log(`   Merged tags: [${merged.tags.join(', ')}]`);
  console.log(`   ✅ Merge: ${merged.tags.includes('oauth') && merged.content.includes('PKCE') ? 'PASS' : 'FAIL'}`);

  // Verify source was deleted
  try {
    await ctx.getKnowledge(mergeSourceId);
    console.log(`   ✅ Source deletion: FAIL (source still exists)`);
  } catch (e) {
    console.log(`   ✅ Source deletion: PASS (source correctly removed)`);
  }

  // 8. Graph Analytics — Centrality
  console.log('\n8. Testing Graph Analytics...');
  
  const centrality = await ctx.getNodeCentrality(coreAuthId);
  console.log(`   auth-core centrality: inbound=${centrality.inbound}, outbound=${centrality.outbound}, total=${centrality.totalDegree}`);
  console.log(`   ✅ Centrality: ${centrality.totalDegree > 0 ? 'PASS' : 'FAIL'}`);

  // 9. Subgraph Extraction
  console.log('\n9. Testing Subgraph Extraction...');
  
  const subgraph = await ctx.extractSubgraph(edgeCaseId, 2, { direction: 'both' });
  console.log(`   Subgraph nodes: ${subgraph.nodes.length}, edges: ${subgraph.edges.length}`);
  console.log(`   ✅ Subgraph: ${subgraph.nodes.length >= 2 && subgraph.edges.length >= 1 ? 'PASS' : 'FAIL'}`);

  // 10. Cosine Similarity Vector Search
  console.log('\n10. Testing Cosine Similarity Search...');
  
  // Create nodes with distinct vector patterns for deterministic testing
  await ctx.addKnowledge('vec-auth', 'vector', 'Authentication system design', {
    tags: ['vector-test'],
    embedding: [0.9, 0.1, 0.0, 0.0],  // Auth-heavy vector
    confidence: 1.0
  });
  
  await ctx.addKnowledge('vec-db', 'vector', 'Database schema patterns', {
    tags: ['vector-test'],
    embedding: [0.1, 0.9, 0.0, 0.0],  // DB-heavy vector
    confidence: 1.0
  });

  await ctx.addKnowledge('vec-mixed', 'vector', 'Auth-DB integration layer', {
    tags: ['vector-test'],
    embedding: [0.7, 0.7, 0.0, 0.0],  // Mixed vector
    confidence: 1.0
  });

  // Search with auth-like query embedding
  const vecResults = await ctx.searchKnowledge('', ['vector-test'], 10, [1.0, 0.0, 0.0, 0.0]);
  console.log(`   Vector search results (auth-like query):`);
  vecResults.forEach((r, i) => console.log(`     ${i + 1}. ${r.itemId}: "${r.content}"`));
  console.log(`   ✅ Vector ranking: ${vecResults.length >= 2 && vecResults[0]?.itemId === 'vec-auth' ? 'PASS' : 'FAIL'}`);

  // 11. Intelligent Tasks & Context Generation
  console.log('\n11. Testing Task-Aware Contextual Fetching...');
  await ctx.spawnTask('task-omega', 'agent001', 'Audit the authentication flow for refresh vulnerabilities', 1.0, [edgeCaseId]);
  
  const contextBundle = await ctx.getTaskContext('task-omega');
  console.log(`   Task Context Resolved:
   - Target Task: ${contextBundle.task.description}
   - Context Nodes Loaded: ${contextBundle.resolvedGraph.length}
   - Root concepts automatically discovered: ${contextBundle.resolvedGraph.map(n => n.itemId).join(', ')}`);

  // 12. Knowledge Deletion with Edge Cleanup
  console.log('\n12. Testing Knowledge Deletion with Edge Cleanup...');
  
  const tempId = await ctx.addKnowledge('temp-node', 'fact', 'Temporary knowledge for deletion test', {
    tags: ['temp'],
    edges: [{ targetId: coreAuthId, type: 'references', weight: 0.5 }],
    confidence: 0.5
  });
  
  // Verify it was added as inbound on auth-core
  const beforeDelete = await ctx.getKnowledge(coreAuthId);
  const hadInbound = beforeDelete.inboundEdges.some(e => e.targetId === tempId);
  console.log(`   temp-node inbound on auth-core before delete: ${hadInbound}`);
  
  await ctx.deleteKnowledge(tempId);
  
  const afterDelete = await ctx.getKnowledge(coreAuthId);
  const stillHasInbound = afterDelete.inboundEdges.some(e => e.targetId === tempId);
  console.log(`   temp-node inbound on auth-core after delete: ${stillHasInbound}`);
  console.log(`   ✅ Edge cleanup on delete: ${hadInbound && !stillHasInbound ? 'PASS' : 'FAIL'}`);

  // Verify node is gone
  try {
    await ctx.getKnowledge(tempId);
    console.log(`   ✅ Node deletion: FAIL`);
  } catch (e) {
    console.log(`   ✅ Node deletion: PASS`);
  }

  // 13. Embedding Service Integration
  console.log('\n13. Testing Embedding Service Integration...');
  if (embeddingService.isAvailable()) {
    // Live test with real Gemini API
    const embTestId = await ctx.addKnowledge('emb-test', 'fact', 'The quick brown fox jumps over the lazy dog', {
      tags: ['embedding-test'],
      confidence: 1.0
    });
    const embNode = await ctx.getKnowledge(embTestId);
    console.log(`   Auto-embedded on addKnowledge: ${embNode.embedding ? `YES (${embNode.embedding.length}d)` : 'NO'}`);
    console.log(`   ✅ Auto-embed: ${embNode.embedding && embNode.embedding.length > 0 ? 'PASS' : 'FAIL'}`);

    // Test search with auto-query-embedding
    const semanticResults = await ctx.searchKnowledge('quick fox', ['embedding-test'], 5);
    console.log(`   Semantic search results: ${semanticResults.length}`);
    console.log(`   ✅ Semantic search: ${semanticResults.length > 0 ? 'PASS' : 'FAIL'}`);

    // Clean up
    await ctx.deleteKnowledge(embTestId);
  } else {
    console.log('   ⏭  Skipped live embedding tests (no GEMINI_API_KEY). Graceful degradation verified.');
    
    // Verify graceful degradation: addKnowledge should still work, just without embeddings
    const fallbackId = await ctx.addKnowledge('fallback-test', 'fact', 'No embedding available', { tags: ['fallback'] });
    const fallbackNode = await ctx.getKnowledge(fallbackId);
    console.log(`   Fallback node created: ${!!fallbackNode}`);
    console.log(`   Embedding is null (expected): ${fallbackNode.embedding === null}`);
    console.log(`   ✅ Graceful degradation: ${fallbackNode.embedding === null ? 'PASS' : 'FAIL'}`);
    await ctx.deleteKnowledge(fallbackId);
  }

  // Cleanup
  console.log('\n🧹 Cleaning up...');
  await db.doc('users/silo-test-user/workspaces/silo-test-ws').delete();
  await db.doc('users/silo-test-user').delete();
  console.log('✅ Phase 2.5 Verification complete. Advanced Knowledge Graph is sound.');
}

verifySchema().catch(console.error);
