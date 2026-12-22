import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './bookmark.service.js';

const listingIdParams = z.object({ listingId: z.string().regex(/^[a-f0-9]{24}$/, 'Not found') });

/** Authenticated user bookmarks: mounted at /api/v1/bookmarks */
export const bookmarksRouter = Router();
bookmarksRouter.use(requireAuth);

bookmarksRouter.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: await svc.listMyBookmarks(req.user) });
});

bookmarksRouter.post('/:listingId', validate({ params: listingIdParams }), async (req, res) => {
  const bookmark = await svc.addBookmark(req.user, req.validated.params.listingId);
  res.status(201).json({ bookmark });
});

bookmarksRouter.delete('/:listingId', validate({ params: listingIdParams }), async (req, res) => {
  await svc.removeBookmark(req.user, req.validated.params.listingId);
  res.status(204).end();
});
