import { getEnv } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { logger } from './lib/logger.js';
import { createApp } from './app.js';
import { ensureCatalogSeeded } from './modules/catalog/catalog.service.js';
import { ensureLocationsSeeded } from './modules/locations/location.service.js';
import { ensurePricingSeeded } from './modules/pricing/pricing.service.js';
import { User } from './modules/users/user.model.js';
import { startAvailabilityJob } from './modules/notifications/availability.job.js';
import { ensurePacksSeeded, startPackJob } from './modules/categoryPacks/categoryPack.service.js';
import {
  ensureOwnerPlansSeeded,
  startOwnerPlanJob,
} from './modules/ownerPlans/ownerPlan.service.js';
import {
  ensureSubscriptionPlansSeeded,
  startSubscriptionJob,
} from './modules/subscriptions/subscription.service.js';

async function main() {
  const env = getEnv();
  await connectDb(env.MONGODB_URI);
  await User.syncIndexes();
  await ensureCatalogSeeded();
  await ensureLocationsSeeded();
  await ensurePricingSeeded();
  await ensureSubscriptionPlansSeeded();
  await ensureOwnerPlansSeeded();
  await ensurePacksSeeded();
  const stopAvailabilityJob = startAvailabilityJob();
  const stopSubscriptionJob = startSubscriptionJob();
  const stopOwnerPlanJob = startOwnerPlanJob();
  const stopPackJob = startPackJob();
  const server = createApp().listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'API listening');
  });

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Shutting down');
    stopAvailabilityJob();
    stopSubscriptionJob();
    stopOwnerPlanJob();
    stopPackJob();
    server.close(async () => {
      await disconnectDb();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start');
  process.exit(1);
});
