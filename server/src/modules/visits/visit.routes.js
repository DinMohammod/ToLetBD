import { Router } from 'express';
import { z } from 'zod';
import { ROLES, VISIT_STATUS_VALUES, createVisitSchema, ownerVisitActionSchema } from '@pp/shared';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './visit.service.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Not found');
const idParams = z.object({ id: objectId });
const listingIdParams = z.object({ listingId: objectId });
const ownerQuery = z.object({ status: z.enum(VISIT_STATUS_VALUES).optional() });

/** Renter visit routes: mounted at /api/v1/visits */
export const visitsRouter = Router();
visitsRouter.use(requireAuth);

visitsRouter.get('/my', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: await svc.listMyVisits(req.user) });
});

visitsRouter.post(
  '/listing/:listingId',
  validate({ params: listingIdParams, body: createVisitSchema }),
  async (req, res) => {
    const visit = await svc.requestVisit(req.user, req.validated.params.listingId, req.body, req);
    res.status(201).json({ visit });
  },
);

visitsRouter.post('/:id/cancel', validate({ params: idParams }), async (req, res) => {
  const visit = await svc.cancelMyVisit(req.user, req.validated.params.id, req);
  res.json({ visit });
});

/** Owner/Agent visit routes: mounted at /api/v1/owner/visits */
export const ownerVisitsRouter = Router();
ownerVisitsRouter.use(requireAuth, requireRole(ROLES.OWNER, ROLES.AGENT));

ownerVisitsRouter.get('/', validate({ query: ownerQuery }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: await svc.listOwnerVisits(req.user, req.validated.query) });
});

ownerVisitsRouter.post(
  '/:id/respond',
  validate({ params: idParams, body: ownerVisitActionSchema }),
  async (req, res) => {
    const visit = await svc.respondToVisit(req.user, req.validated.params.id, req.body, req);
    res.json({ visit });
  },
);
