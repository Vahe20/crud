import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import { createConnection } from 'mongoose';
import { connectDB } from '../src/config/database';

export async function openTestDatabase(t: TestContext) {
  const uri = process.env.MONGO_TEST_URI;
  assert.ok(uri, 'Set MONGO_TEST_URI to run the MongoDB integration tests');

  const dbName = `backend_mongo_test_${randomUUID().replaceAll('-', '')}`;
  const openRawConnection = () => createConnection(uri, { dbName }).asPromise();
  const initialized = connectDB(uri, dbName);

  t.after(async () => {
    const database = await initialized.catch(() => undefined);
    const cleanup =
      database?.connection.readyState === 1 ? database.connection : await openRawConnection();
    try {
      assert.equal(cleanup.name, dbName);
      await cleanup.dropDatabase();
    } finally {
      await cleanup.close();
    }
  });

  const database = await initialized;
  return { database, uri, dbName };
}
