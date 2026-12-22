import { Router } from 'express';
import { z } from 'zod';
import { adminComplaintsQuerySchema, adminReviewComplaintSchema } from '@pp/shared';
import { validate } from '../../middleware/validate.js';
import * as svc from './complaintReview.service.js';

const idParams = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/, 'Not found') });

/**
 * Admin complaint review: mounted at /api/v1/admin/complaints. The admin router in front of it
 * already requires a signed-in admin (requireAuth + requireRole('admin')).
 */
export const adminComplaintsRouter = Router();
adminComplaintsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

adminComplaintsRouter.get(
  '/',
  validate({ query: adminComplaintsQuerySchema }),
  async (req, res) => {
    res.json(await svc.listForReview(req.validated.query));
  },
);

adminComplaintsRouter.get('/:id/attachment', validate({ params: idParams }), async (req, res) => {
  const bytes = await svc.getAttachmentForAdmin(req.validated.params.id, req);
  res.set('Content-Type', 'image/webp');
  res.set('Content-Disposition', 'inline');
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.send(bytes);
});

adminComplaintsRouter.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ complaint: await svc.getForReview(req.validated.params.id) });
});

adminComplaintsRouter.patch(
  '/:id',
  validate({ params: idParams, body: adminReviewComplaintSchema }),
  async (req, res) => {
    res.json({ complaint: await svc.reviewComplaint(req.validated.params.id, req.body, req) });
  },
);
