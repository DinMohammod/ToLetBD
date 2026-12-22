import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  COMPLAINT_REASON_VALUES,
  COMPLAINT_REPORTER_ROLES,
  COMPLAINT_STATUS_VALUES,
  ERROR_CODES,
  ROLES,
  VERIFICATION_STATUS_VALUES,
  adminReviewVerificationSchema,
  adminUpdateComplaintSchema,
  createComplaintSchema,
  createGeneralComplaintSchema,
  createVerificationSchema,
} from '@pp/shared';
import { badRequest, forbidden } from '../../lib/errors.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './trust.service.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Not found');
const idParams = z.object({ id: objectId });
const listingIdParams = z.object({ listingId: objectId });
const verificationQuery = z.object({ status: z.enum(VERIFICATION_STATUS_VALUES).optional() });
const complaintQuery = z.object({
  status: z.enum(COMPLAINT_STATUS_VALUES).optional(),
  reason: z.enum(COMPLAINT_REASON_VALUES).optional(),
  reporterRole: z.enum(COMPLAINT_REPORTER_ROLES).optional(),
});

const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ATTACHMENT_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
});

function optionalAttachment(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  attachmentUpload.single('attachment')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return next(badRequest('Attachment must be under 5 MB'));
    if (err) return next(badRequest('Upload one JPG, PNG or WebP image'));
    next();
  });
}

/** Authenticated user complaints: mounted at /api/v1/complaints */
export const complaintsRouter = Router();
complaintsRouter.use(requireAuth);

/** Admins review complaints; they never file them, so their reports can't skew the queue. */
function rejectAdmins(req, _res, next) {
  if (req.user.hasRole(ROLES.ADMIN)) {
    return next(forbidden('Admins cannot submit complaints', ERROR_CODES.FORBIDDEN));
  }
  next();
}

/** The reporter's own screenshot, decrypted; anyone else gets 404. */
complaintsRouter.get(
  '/:id/attachment',
  validate({ params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/, 'Not found') }) }),
  async (req, res) => {
    const { bytes } = await svc.loadComplaintAttachment(req.validated.params.id, {
      reporterId: req.user._id,
    });
    res.set('Content-Type', 'image/webp');
    res.set('Content-Disposition', 'inline');
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    res.send(bytes);
  },
);

complaintsRouter.get('/my', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: await svc.listMyComplaints(req.user) });
});

complaintsRouter.post(
  '/',
  rejectAdmins,
  optionalAttachment,
  validate({ body: createGeneralComplaintSchema }),
  async (req, res) => {
    const complaint = await svc.fileGeneralComplaint(req.user, req.body, req.file?.buffer, req);
    res.status(201).json({ complaint });
  },
);

complaintsRouter.post(
  '/listing/:listingId',
  rejectAdmins,
  validate({ params: listingIdParams, body: createComplaintSchema }),
  async (req, res) => {
    const complaint = await svc.fileComplaint(
      req.user,
      req.validated.params.listingId,
      req.body,
      req,
    );
    res.status(201).json({ complaint });
  },
);

/** Owner/Agent verification requests: mounted at /api/v1/owner/verifications */
export const ownerVerificationsRouter = Router();
ownerVerificationsRouter.use(requireAuth, requireRole(ROLES.OWNER, ROLES.AGENT));

ownerVerificationsRouter.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await svc.listOwnerVerifications(req.user));
});

ownerVerificationsRouter.post(
  '/',
  validate({ body: createVerificationSchema }),
  async (req, res) => {
    const verification = await svc.submitVerification(req.user, req.body, req);
    res.status(201).json({ verification });
  },
);

/** Admin trust & moderation routes: mounted at /api/v1/admin/trust */
export const adminTrustRouter = Router();

adminTrustRouter.get('/verifications', validate({ query: verificationQuery }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: await svc.listAdminVerifications(req.validated.query) });
});

adminTrustRouter.post(
  '/verifications/:id/review',
  validate({ params: idParams, body: adminReviewVerificationSchema }),
  async (req, res) => {
    const verification = await svc.reviewVerification(req.validated.params.id, req.body, req);
    res.json({ verification });
  },
);

adminTrustRouter.get('/complaints', validate({ query: complaintQuery }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: await svc.listAdminComplaints(req.validated.query) });
});

adminTrustRouter.post(
  '/complaints/:id/update',
  validate({ params: idParams, body: adminUpdateComplaintSchema }),
  async (req, res) => {
    const complaint = await svc.updateComplaint(req.validated.params.id, req.body, req);
    res.json({ complaint });
  },
);
