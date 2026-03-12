import admin from 'firebase-admin';

async function test() {
  console.log('Testing Firestore...');
  process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
  admin.initializeApp({ projectId: 'test-project' });
  const db = admin.firestore();
  console.log('Writing doc...');
  await db.collection('test').doc('doc').set({ hello: 'world' });
  console.log('Done!');
  process.exit(0);
}

test().catch(err => {
  console.error(err);
  process.exit(1);
});
