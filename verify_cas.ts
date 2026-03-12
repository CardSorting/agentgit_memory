import { Connection, Workspace } from './src/core/index.js';
import * as admin from 'firebase-admin';

async function verifyCAS() {
  const conn = new Connection({ projectId: 'agentgit-verification' });
  const ws = new Workspace(conn, 'verifier', 'test-cas');
  await ws.init();
  const repo = await ws.createRepo(`verify-${Date.now()}`);
  const ft = repo.files();

  const content = "Truly immutable content.";
  
  console.log("Writing file 1...");
  const commit1 = await ft.writeFile('main', 'file1.txt', content, 'Verifier');
  
  console.log("Writing file 2 with same content...");
  const commit2 = await ft.writeFile('main', 'file2.txt', content, 'Verifier');

  const node1 = await repo.checkout(commit1);
  const node2 = await repo.checkout(commit2);

  const fid1 = node1?.tree?.['file1.txt'];
  const fid2 = node2?.tree?.['file2.txt'];

  console.log(`File 1 ID: ${fid1}`);
  console.log(`File 2 ID: ${fid2}`);

  if (fid1 === fid2) {
    console.log("✅ CAS Verification Passed: Content de-duplication verified.");
  } else {
    console.error("❌ CAS Verification Failed: Same content resulted in different IDs.");
  }

  await ws.deleteRepo(repo.basePath.split('/').pop()!);
}

// verifyCAS().catch(console.error);
console.log("Verification script prepared. (Firebase credentials required to run)");
