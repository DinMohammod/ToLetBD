import { Router } from 'express';
import { ROLES } from '@pp/shared';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { getOwnerAnalytics } from './analytics.service.js';

/** Owner/Agent listing analytics: mounted at /api/v1/owner/analytics */
export const ownerAnalyticsRouter = Router();
ownerAnalyticsRouter.use(requireAuth, requireRole(ROLES.OWNER, ROLES.AGENT));

ownerAnalyticsRouter.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await getOwnerAnalytics(req.user));
});
