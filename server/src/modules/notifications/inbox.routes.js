import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { countMyUnread, listMyNotifications, markAllRead, markRead } from './inbox.service.js';

const idParams = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/, 'Not found') });
const listQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

/**
 * The signed-in user's own inbox: mounted at /api/v1/notifications. Every query is scoped to
 * req.user, so nobody can read or change another person's notifications.
 */
export const notificationsRouter = Router();
notificationsRouter.use(requireAuth, (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

notificationsRouter.get('/', validate({ query: listQuery }), async (req, res) => {
  res.json(await listMyNotifications(req.user, req.validated.query));
});

// Cheap poll for the navbar bell.
notificationsRouter.get('/unread-count', async (req, res) => {
  res.json({ unreadCount: await countMyUnread(req.user) });
});

// Registered before /:id/read so "read-all" is never taken for an id.
notificationsRouter.patch('/read-all', async (req, res) => {
  res.json(await markAllRead(req.user));
});

notificationsRouter.patch('/:id/read', validate({ params: idParams }), async (req, res) => {
  res.json(await markRead(req.user, req.validated.params.id));
});
