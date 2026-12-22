import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  PHOTO_LIMITS,
  ROLES,
  adminApproveSchema,
  adminListingsQuerySchema,
  adminRejectSchema,
  availabilitySchema,
  listingCreateSchema,
  listingDraftSchema,
  listingPrivateSchema,
  photoOrderSchema,
  publicListingsQuerySchema,
} from '@pp/shared';
import { badRequest } from '../../lib/errors.js';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './listing.service.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Not found');
const idParams = z.object({ id: objectId });
const photoParams = z.object({ id: objectId, photoId: objectId });

// ------------------------------------------------------------------ public

export const listingsRouter = Router();

listingsRouter.get('/', validate({ query: publicListingsQuerySchema }), async (req, res) => {
  res.json(await svc.listPublic(req.validated.query));
});

listingsRouter.get('/:id', optionalAuth, validate({ params: idParams }), async (req, res) => {
  if (req.user) res.set('Cache-Control', 'no-store');
  res.json({ listing: await svc.getPublic(req.validated.params.id, req.user) });
});

/** House nameplate photo: for the owner, admins and renters who unlocked the listing only. */
listingsRouter.get(
  '/:id/nameplate',
  requireAuth,
  validate({ params: idParams }),
  async (req, res) => {
    const bytes = await svc.getNameplate(req.user, req.validated.params.id);
    res.set('Cache-Control', 'private, no-store');
    res.set('Content-Type', 'image/webp');
    res.send(bytes);
  },
);

// ------------------------------------------------------------------ owner

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PHOTO_LIMITS.maxBytes, files: 1, fields: 0 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
});

/** One photo per request, field name "photo". Multer errors become normal 400 responses. */
function singlePhoto(req, res, next) {
  upload.single('photo')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return next(badRequest('A photo must be under 8 MB'));
    if (err) return next(badRequest('Upload one photo at a time'));
    if (!req.file) return next(badRequest('Choose a JPG, PNG or WebP photo'));
    next();
  });
}

export const ownerListingsRouter = Router();
ownerListingsRouter.use(requireAuth, requireRole(ROLES.OWNER, ROLES.AGENT));

ownerListingsRouter.get('/eligibility', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await svc.getOwnerListingEligibility(req.user));
});

ownerListingsRouter.get('/', async (req, res) => {
  res.json({ items: await svc.listMyListings(req.user) });
});

ownerListingsRouter.post('/', validate({ body: listingCreateSchema }), async (req, res) => {
  res.status(201).json({ listing: await svc.createListing(req.user, req.body) });
});

ownerListingsRouter.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ listing: await svc.getMyListing(req.user, req.validated.params.id) });
});

ownerListingsRouter.patch(
  '/:id',
  validate({ params: idParams, body: listingDraftSchema }),
  async (req, res) => {
    res.json({ listing: await svc.updateMyListing(req.user, req.validated.params.id, req.body) });
  },
);

ownerListingsRouter.delete('/:id', validate({ params: idParams }), async (req, res) => {
  await svc.deleteMyListing(req.user, req.validated.params.id, req);
  res.status(204).end();
});

ownerListingsRouter.put(
  '/:id/private',
  validate({ params: idParams, body: listingPrivateSchema }),
  async (req, res) => {
    const listing = await svc.setMyListingPrivate(req.user, req.validated.params.id, req.body, req);
    res.json({ listing });
  },
);

ownerListingsRouter.post(
  '/:id/photos',
  validate({ params: idParams }),
  singlePhoto,
  async (req, res) => {
    const listing = await svc.addMyListingPhoto(req.user, req.validated.params.id, req.file.buffer);
    res.status(201).json({ listing });
  },
);

ownerListingsRouter.put(
  '/:id/nameplate',
  validate({ params: idParams }),
  singlePhoto,
  async (req, res) => {
    const { id } = req.validated.params;
    res.json({ listing: await svc.setMyNameplate(req.user, id, req.file.buffer, req) });
  },
);

ownerListingsRouter.delete('/:id/nameplate', validate({ params: idParams }), async (req, res) => {
  res.json({ listing: await svc.removeMyNameplate(req.user, req.validated.params.id, req) });
});

ownerListingsRouter.put(
  '/:id/photos/order',
  validate({ params: idParams, body: photoOrderSchema }),
  async (req, res) => {
    const listing = await svc.reorderMyListingPhotos(
      req.user,
      req.validated.params.id,
      req.body.ids,
    );
    res.json({ listing });
  },
);

ownerListingsRouter.delete(
  '/:id/photos/:photoId',
  validate({ params: photoParams }),
  async (req, res) => {
    const { id, photoId } = req.validated.params;
    res.json({ listing: await svc.removeMyListingPhoto(req.user, id, photoId) });
  },
);

ownerListingsRouter.post('/:id/submit', validate({ params: idParams }), async (req, res) => {
  res.json({ listing: await svc.submitMyListing(req.user, req.validated.params.id, req) });
});

ownerListingsRouter.patch(
  '/:id/availability',
  validate({ params: idParams, body: availabilitySchema }),
  async (req, res) => {
    const { id } = req.validated.params;
    res.json({
      listing: await svc.setMyListingAvailability(req.user, id, req.body.availability, req),
    });
  },
);

ownerListingsRouter.post('/:id/archive', validate({ params: idParams }), async (req, res) => {
  res.json({ listing: await svc.archiveMyListing(req.user, req.validated.params.id, req) });
});

ownerListingsRouter.post('/:id/restore', validate({ params: idParams }), async (req, res) => {
  res.json({ listing: await svc.restoreMyListing(req.user, req.validated.params.id, req) });
});

// ------------------------------------------------------------------ admin (mounted under /admin)

export const adminListingsRouter = Router();

/** Mounted at /admin/owners by the admin router (admin role required there). */
export const adminOwnersRouter = Router();
adminOwnersRouter.get(
  '/',
  validate({
    query: z.object({
      search: z.string().trim().max(80).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25),
    }),
  }),
  async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await svc.listOwnersForAdmin(req.validated.query));
  },
);

adminListingsRouter.get('/', validate({ query: adminListingsQuerySchema }), async (req, res) => {
  res.json(await svc.listForAdmin(req.validated.query));
});

adminListingsRouter.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ listing: await svc.getForAdmin(req.validated.params.id, req) });
});

adminListingsRouter.post(
  '/:id/approve',
  validate({ params: idParams, body: adminApproveSchema }),
  async (req, res) => {
    res.json({ listing: await svc.approveListing(req.validated.params.id, req.body, req) });
  },
);

adminListingsRouter.post(
  '/:id/reject',
  validate({ params: idParams, body: adminRejectSchema }),
  async (req, res) => {
    res.json({ listing: await svc.rejectListing(req.validated.params.id, req.body, req) });
  },
);

adminListingsRouter.patch(
  '/:id/availability',
  validate({ params: idParams, body: availabilitySchema }),
  async (req, res) => {
    const { id } = req.validated.params;
    res.json({
      listing: await svc.setAdminListingAvailability(id, req.body.availability, req),
    });
  },
);
