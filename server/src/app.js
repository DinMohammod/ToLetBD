import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import crypto from 'node:crypto';
import { getEnv } from './config/env.js';
import { logger } from './lib/logger.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { healthRouter } from './modules/health/health.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { catalogRouter } from './modules/catalog/catalog.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { locationsRouter } from './modules/locations/location.routes.js';
import { listingsRouter, ownerListingsRouter } from './modules/listings/listing.routes.js';
import { pricingRouter } from './modules/pricing/pricing.routes.js';
import { paymentsRouter } from './modules/payments/payment.routes.js';
import { ownerVisitsRouter, visitsRouter } from './modules/visits/visit.routes.js';
import { ownerNotificationsRouter } from './modules/notifications/notification.routes.js';
import { notificationsRouter } from './modules/notifications/inbox.routes.js';
import { sitemapRouter } from './modules/seo/sitemap.routes.js';
import { clientAppRouter } from './modules/seo/clientApp.js';
import { complaintsRouter, ownerVerificationsRouter } from './modules/trust/trust.routes.js';
import { bookmarksRouter } from './modules/bookmarks/bookmark.routes.js';
import { ownerAnalyticsRouter } from './modules/analytics/analytics.routes.js';
import { ownerVerificationRouter } from './modules/verification/ownerVerification.routes.js';
import { reviewsRouter } from './modules/reviews/review.routes.js';
import { userPacksRouter } from './modules/categoryPacks/categoryPack.routes.js';
import {
  featureListingRouter,
  ownerSubscriptionRouter,
} from './modules/ownerPlans/ownerPlan.routes.js';
import {
  listingUnlockRouter,
  subscriptionsRouter,
} from './modules/subscriptions/subscription.routes.js';
import { MEDIA_URL_PREFIX } from './lib/storage/index.js';

/**
 * Builds the Express app without starting a server, so tests can use it with supertest.
 * @param {{ rateLimits?: boolean }} options  rateLimits=false is only for tests that send many requests.
 */
export function createApp({ rateLimits = true } = {}) {
  const env = getEnv();
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);

  // Helmet's defaults, plus the image hosts the site shows: Cloudinary (listing photos and avatars),
  // OpenStreetMap tiles (maps), Unsplash (photos of the demo listings) and blob: (photo previews
  // before upload).
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'img-src': [
            "'self'",
            'data:',
            'blob:',
            'https://res.cloudinary.com',
            'https://tile.openstreetmap.org',
            'https://images.unsplash.com',
          ],
        },
      },
    }),
  );
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || env.CLIENT_ORIGINS.includes(origin)),
      credentials: true,
    }),
  );
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) =>
        req.headers['x-request-id']?.toString().slice(0, 64) || crypto.randomUUID(),
      autoLogging: env.NODE_ENV !== 'test',
      // Log only what is needed to trace a request: no headers, cookies, IP addresses or query strings.
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, path: req.url?.split('?')[0] }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  // Complaint screenshots are private (served only through checked endpoints). Old public files
  // under this path, if any remain, are never served.
  app.use(`${MEDIA_URL_PREFIX}/complaints`, (_req, res) =>
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } }),
  );
  // Listing photos (local storage driver). Files are re-encoded on upload and named randomly.
  app.use(
    MEDIA_URL_PREFIX,
    express.static(env.UPLOAD_DIR, {
      index: false,
      dotfiles: 'deny',
      maxAge: '30d',
      immutable: true,
    }),
  );
  // A test copy of the site stays out of search results.
  if (env.APP_ENV === 'staging') {
    app.use((_req, res, next) => {
      res.set('X-Robots-Tag', 'noindex, nofollow');
      next();
    });
  }
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = express.Router();
  if (rateLimits) api.use(apiLimiter());
  app.locals.rateLimits = rateLimits; // read by route-level limiters (see middleware/rateLimit.js)
  api.use('/health', healthRouter);
  // What the web app needs to know about this copy of the site (no secrets).
  api.get('/site', (_req, res) => res.json({ demo: env.APP_ENV === 'staging' }));
  api.use('/auth', authRouter({ rateLimits }));
  api.use('/users', usersRouter);
  api.use('/catalog', catalogRouter);
  api.use('/locations', locationsRouter);
  api.use('/pricing', pricingRouter);
  api.use('/payments', paymentsRouter);
  api.use('/visits', visitsRouter);
  api.use('/owner/visits', ownerVisitsRouter);
  api.use('/owner/notifications', ownerNotificationsRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/owner/verifications', ownerVerificationsRouter);
  api.use('/owner/verification', ownerVerificationRouter);
  api.use('/listings/:listingId/reviews', reviewsRouter);
  api.use('/listings/:id/unlock', listingUnlockRouter);
  api.use('/subscriptions', subscriptionsRouter);
  api.use('/user', userPacksRouter);
  api.use('/owner/subscription', ownerSubscriptionRouter);
  api.use('/owner/listings/:id/feature', featureListingRouter);
  api.use('/owner/analytics', ownerAnalyticsRouter);
  api.use('/bookmarks', bookmarksRouter);
  api.use('/complaints', complaintsRouter);
  api.use('/listings', listingsRouter);
  api.use('/owner/listings', ownerListingsRouter);
  api.use('/admin', adminRouter);

  app.use('/api/v1', api);
  app.use('/sitemap.xml', sitemapRouter);
  if (env.CLIENT_DIST_DIR) {
    app.use(clientAppRouter(env.CLIENT_DIST_DIR, { demo: env.APP_ENV === 'staging' }));
  }
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
