import { Router } from 'express';
import { z } from 'zod';
import {
  adminCreateLocationSchema,
  adminUpdateLocationSchema,
  locationKeySchema,
} from '@pp/shared';
import { validate } from '../../middleware/validate.js';
import { createLocation, listChildren, updateLocation } from './location.service.js';

const childrenQuery = z.object({ parent: locationKeySchema.optional() });
const keyParams = z.object({ key: locationKeySchema });

/** Public: GET /locations?parent=<key> lists the places under a place (divisions without parent). */
export const locationsRouter = Router();

locationsRouter.get('/', validate({ query: childrenQuery }), async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ items: await listChildren(req.validated.query.parent) });
});

/** Admin: mounted at /admin/locations behind requireAuth + requireRole(admin). */
export const adminLocationsRouter = Router();

adminLocationsRouter.get('/', validate({ query: childrenQuery }), async (req, res) => {
  res.json({ items: await listChildren(req.validated.query.parent, { admin: true }) });
});

adminLocationsRouter.post('/', validate({ body: adminCreateLocationSchema }), async (req, res) => {
  res.status(201).json({ location: await createLocation(req.body, req) });
});

adminLocationsRouter.patch(
  '/:key',
  validate({ params: keyParams, body: adminUpdateLocationSchema }),
  async (req, res) => {
    res.json({ location: await updateLocation(req.validated.params.key, req.body, req) });
  },
);
