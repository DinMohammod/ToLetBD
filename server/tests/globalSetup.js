import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replSet;

/** One in-memory MongoDB replica set for the whole test run (replica set = transactions work, like production). */
export async function setup({ provide }) {
  replSet = await MongoMemoryReplSet.create({
    // Pinned so every machine and CI run tests against the same server version. Override with MONGOMS_VERSION.
    binary: { version: process.env.MONGOMS_VERSION || '7.0.24' },
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  provide('mongoUri', replSet.getUri());
}

export async function teardown() {
  await replSet?.stop();
}
