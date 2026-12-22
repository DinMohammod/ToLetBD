import { Router } from 'express';
import { z } from 'zod';
import { createReviewSchema } from '@pp/shared';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './review.service.js';

const params = z.object({ listingId: z.string().regex(/^[a-f0-9]{24}$/, 'Not found') });

/** Mounted at /api/v1/listings/:listingId/reviews */
export const reviewsRouter = Router({ mergeParams: true });

reviewsRouter.get('/', optionalAuth, validate({ params }), async (req, res) => {
  if (req.user) res.set('Cache-Control', 'no-store');
  res.json(await svc.listForListing(req.validated.params.listingId, req.user));
});

reviewsRouter.post(
  '/',
  requireAuth,
  validate({ params, body: createReviewSchema }),
  async (req, res) => {
    const review = await svc.createReview(req.user, req.validated.params.listingId, req.body, req);
    res.status(201).json({ review });
  },
);

reviewsRouter.delete('/mine', requireAuth, validate({ params }), async (req, res) => {
  await svc.deleteMyReview(req.user, req.validated.params.listingId, req);
  res.status(204).end();
});
