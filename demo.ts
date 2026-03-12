import { Connection, Workspace } from './src/index.js';

async function hyperDemo() {
  console.log('🌌 AgentGit — Hyper-Mirror (Final Tier) Demo\n');

  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
  }

  const conn = new Connection({ projectId: 'hyper-mirror-demo' });
  const ws = new Workspace(conn, 'power-user', 'workspace-omega');
  await ws.init();

  const repo = await ws.createRepo('hyper-repo');
  const ft = repo.files();

  // 1. Setup Base History
  console.log('1. Setting up base history...');
  const baseId = await ft.writeFile('main', 'config.json', '{"v": 1}', 'Alice', { message: 'Base config' });
  await ft.writeFile('main', 'readme.md', '# Project Omega', 'Alice', { message: 'Readme' });

  // 2. Intelligent Three-Way Merge (Non-conflicting)
  console.log('\n2. Testing Intelligent Three-Way Merge (No Conflicts)...');
  await repo.createBranch('feat-a', 'main');
  await repo.createBranch('feat-b', 'main');
  
  await ft.writeFile('feat-a', 'feature-a.ts', 'export const A = 1;', 'Alice');
  await ft.writeFile('feat-b', 'feature-b.ts', 'export const B = 2;', 'Bob');

  console.log('   Merging feat-a into main...');
  await repo.merge('feat-a', 'main', 'Alice');
  console.log('   Merging feat-b into main...');
  await repo.merge('feat-b', 'main', 'Bob');
  
  const status = await repo.status('main');
  console.log(`   Success! Main now has ${status.fileCount} files (no conflicts).`);

  // 3. Conflict Detection
  console.log('\n3. Testing Conflict Detection...');
  await repo.createBranch('edit-1', 'main');
  await repo.createBranch('edit-2', 'main');
  
  await ft.writeFile('edit-1', 'config.json', '{"v": 1.1}', 'Alice');
  await ft.writeFile('edit-2', 'config.json', '{"v": 1.2}', 'Bob');

  try {
    console.log('   Attempting to merge edit-2 into edit-1 (expected conflict)...');
    await repo.merge('edit-2', 'edit-1', 'Bob');
  } catch (e: any) {
    console.log(`   Caught expected error: ${e.message}`);
  }

  // 4. Bisect (Binary Search History)
  console.log('\n4. Running Bisect to find a "bad" commit...');
  await ft.writeFile('main', 'math.ts', 'export const val = 1;', 'Alice'); // Node 1 (Good)
  const goodId = await repo.resolveRef('main');
  await ft.writeFile('main', 'math.ts', 'export const val = 2;', 'Alice'); // Node 2 (Wait...)
  await ft.writeFile('main', 'math.ts', 'export const val = -999;', 'Alice'); // Node 3 (Bad!)
  await ft.writeFile('main', 'math.ts', 'export const val = -1000;', 'Alice'); // Node 4 (Still Bad)
  
  const badId = await repo.resolveRef('main');
  
  const firstBad = await repo.bisect(badId, goodId, async (node) => {
    try {
      // True verification: Read the actual file from this exact commit node in history
      const file = await ft.readFileAtNode(node.id, 'math.ts');
      
      // Parse the actual code to find the regression
      const match = file.content.match(/export const val = (-?\\d+);/);
      if (!match) return true; // Could not find export, consider good
      
      // Good if positive. The regression introduced a negative value.
      const num = parseInt(match[1]!, 10);
      return num > 0;
    } catch (e: any) {
      // File didn't exist yet, we'll consider that 'good' for this bisect window
      return true;
    }
  });
  console.log(`   Bisect found first regression: ${firstBad.message}`);

  // 5. Sub-Repositories (Dependencies)
  console.log('\n5. Attaching Sub-Repository...');
  await ft.addSubRepo('main', 'libs/shared-utils', 'utils-repo-v1', 'Alice');
  const subrepos = await ft.listSubRepos('main');
  console.log(`   Registered sub-repos:`, subrepos);

  // 6. Patches (Portability)
  console.log('\n6. Creating and applying a Patch...');
  const patch = await repo.createPatch(baseId, badId);
  console.log(`   Patch created with ${patch.nodes.length} nodes and ${Object.keys(patch.files).length} file snapshots.`);
  
  await repo.createBranch('patch-target', 'main');
  await repo.reset('patch-target', baseId, 'Alice'); // Move back to base
  await repo.applyPatch('patch-target', patch, 'Alice');
  const patchStatus = await repo.status('patch-target');
  console.log(`   Patch applied. Branch 'patch-target' head: ${patchStatus.headMessage}`);

  // 7. V2 Enterprise Features (GC & Hierarchical Listing)
  console.log('\n7. Testing V2 Enterprise Features (GC & Hierarchical Listing)...');
  const dirEntries = await ft.listDirectory('main', 'libs');
  console.log(`   Contents of 'libs/':`, dirEntries.map(e => `${e.name} (${e.type})`));

  console.log('   Running Enterprise Garbage Collection...');
  const gcResult = await repo.gc();
  console.log(`   GC Complete: Pruned ${gcResult.prunedNodes} nodes and ${gcResult.prunedTrees} tree snapshots.`);

  console.log('\n🌌 Hyper-Mirror complete. AgentGit is now a Tier-1 Git engine.');
}

hyperDemo().catch(console.error);
