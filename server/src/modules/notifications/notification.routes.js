import { Router } from 'express';
import { z } from 'zod';
import { ROLES, availabilitySchema } from '@pp/shared';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  answerNotification,
  dismissNotification,
  listOwnerNotifications,
} from './notification.service.js';

const idParams = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/, 'Not found') });

/** Owner/Agent in-app availability notifications: mounted at /api/v1/owner/notifications */
export const ownerNotificationsRouter = Router();
ownerNotificationsRouter.use(requireAuth, requireRole(ROLES.OWNER, ROLES.AGENT));

ownerNotificationsRouter.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await listOwnerNotifications(req.user));
});

ownerNotificationsRouter.post(
  '/:id/answer',
  validate({ params: idParams, body: availabilitySchema }),
  async (req, res) => {
    const notification = await answerNotification(req.user, req.validated.params.id, req.body, req);
    res.json({ notification });
  },
);

ownerNotificationsRouter.post('/:id/dismiss', validate({ params: idParams }), async (req, res) => {
  const notification = await dismissNotification(req.user, req.validated.params.id);
  res.json({ notification });
});
