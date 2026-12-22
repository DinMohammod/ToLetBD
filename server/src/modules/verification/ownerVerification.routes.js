import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  DOC_VERIFICATION_STATUS_VALUES,
  OWNER_DOCUMENT_KINDS,
  PHOTO_LIMITS,
  ROLES,
  adminReviewOwnerVerificationSchema,
  ownershipProofSchema,
} from '@pp/shared';
import { badRequest } from '../../lib/errors.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './ownerVerification.service.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Not found');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PHOTO_LIMITS.maxBytes, files: 3, fields: 2 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
});

/** Multer errors and missing files become normal 400 responses. */
const files = (fields) => (req, res, next) =>
  upload.fields(fields.map((name) => ({ name, maxCount: 1 })))(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return next(badRequest('Each photo must be under 8 MB'));
    if (err) return next(badRequest('Upload the photos again'));
    const missing = fields.filter((f) => !req.files?.[f]?.[0]);
    if (missing.length) {
      return next(
        badRequest(
          'Add every photo as a JPG, PNG or WebP image',
          missing.map((path) => ({ path, message: 'Add this photo' })),
        ),
      );
    }
    next();
  });

const noStore = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/** Owner and agent side: mounted at /api/v1/owner/verification */
export const ownerVerificationRouter = Router();
ownerVerificationRouter.use(requireAuth, requireRole(ROLES.OWNER, ROLES.AGENT), noStore);

ownerVerificationRouter.get('/', async (req, res) => {
  res.json({ verification: await svc.getMyVerification(req.user) });
});

ownerVerificationRouter.post(
  '/identity',
  files(['nidFront', 'nidBack', 'selfie']),
  async (req, res) => {
    const f = (name) => req.files[name][0].buffer;
    const verification = await svc.submitIdentity(
      req.user,
      { nidFront: f('nidFront'), nidBack: f('nidBack'), selfie: f('selfie') },
      req,
    );
    res.status(201).json({ verification });
  },
);

ownerVerificationRouter.post(
  '/ownership',
  files(['document']),
  validate({ body: ownershipProofSchema }),
  async (req, res) => {
    const verification = await svc.submitOwnership(
      req.user,
      req.body,
      req.files.document[0].buffer,
      req,
    );
    res.status(201).json({ verification });
  },
);

/** Admin side: mounted at /api/v1/admin/verifications (the admin router checks the role). */
export const adminOwnerVerificationsRouter = Router();
adminOwnerVerificationsRouter.use(noStore);

adminOwnerVerificationsRouter.get(
  '/',
  validate({
    query: z.object({ status: z.enum([...DOC_VERIFICATION_STATUS_VALUES, 'all']).optional() }),
  }),
  async (req, res) => {
    res.json({ items: await svc.listForAdmin(req.validated.query) });
  },
);

adminOwnerVerificationsRouter.get(
  '/:id/documents/:kind',
  validate({ params: z.object({ id: objectId, kind: z.enum(OWNER_DOCUMENT_KINDS) }) }),
  async (req, res) => {
    const { id, kind } = req.validated.params;
    const bytes = await svc.getDocumentForAdmin(id, kind, req);
    res.set('Content-Type', 'image/webp');
    res.set('Content-Disposition', 'inline');
    res.send(bytes);
  },
);

adminOwnerVerificationsRouter.post(
  '/:id/review',
  validate({ params: z.object({ id: objectId }), body: adminReviewOwnerVerificationSchema }),
  async (req, res) => {
    res.json({ verification: await svc.reviewForAdmin(req.validated.params.id, req.body, req) });
  },
);
