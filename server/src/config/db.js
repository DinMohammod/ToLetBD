import mongoose from 'mongoose';
import { logger } from '../lib/logger.js';

// Treat query filters as data, never as operators (blocks NoSQL operator injection such as {"$gt": ""}).
mongoose.set('sanitizeFilter', true);
mongoose.set('strictQuery', true);

export async function connectDb(uri) {
  await mongoose.connect(uri, { autoIndex: true });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName) {
    logger.warn(
      'MongoDB is not running as a replica set: transactions (payments, unlocks) will fail. See README.',
    );
  }
  logger.info({ db: mongoose.connection.name }, 'MongoDB connected');
  return mongoose.connection;
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
