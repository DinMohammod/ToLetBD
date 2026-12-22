import { z } from 'zod';
import { CONTACT_IN_TEXT_MESSAGE, findContactInfo } from '../listings/contactInfo.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/, 'Invalid id');

export const VERIFICATION_LEVEL = Object.freeze({
  NONE: 'none',
  IDENTITY: 'identity',
  OWNERSHIP: 'ownership',
  SITE_VISIT: 'site_visit',
});
export const VERIFICATION_LEVEL_VALUES = Object.freeze(Object.values(VERIFICATION_LEVEL));
export const REQUESTABLE_VERIFICATION_LEVELS = Object.freeze([
  VERIFICATION_LEVEL.IDENTITY,
  VERIFICATION_LEVEL.OWNERSHIP,
  VERIFICATION_LEVEL.SITE_VISIT,
]);

export const VERIFICATION_LEVEL_LABELS = Object.freeze({
  none: 'Unverified',
  identity: 'Identity verified',
  ownership: 'Ownership verified',
  site_visit: 'Site visit verified',
});

export const VERIFICATION_STATUS = Object.freeze({
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
});
export const VERIFICATION_STATUS_VALUES = Object.freeze(Object.values(VERIFICATION_STATUS));

export const VERIFICATION_TARGET = Object.freeze({
  OWNER: 'owner',
  LISTING: 'listing',
});
export const VERIFICATION_TARGET_VALUES = Object.freeze(Object.values(VERIFICATION_TARGET));

export const COMPLAINT_REPORTER_ROLES = Object.freeze(['user', 'owner']);

export const COMPLAINT_REASON_VALUES = Object.freeze([
  'wrong_contact',
  'wrong_location',
  'already_rented',
  'misleading_info',
  'fraud_suspected',
  'payment_issue',
  'misbehavior',
  'technical_bug',
  'other',
]);

export const COMPLAINT_REASON_LABELS = Object.freeze({
  wrong_contact: 'Wrong or unreachable contact',
  wrong_location: 'Wrong location or address',
  already_rented: 'Already rented out',
  misleading_info: 'Misleading photos or details',
  fraud_suspected: 'Suspected fraud or scam',
  payment_issue: 'Payment or unlock issue',
  misbehavior: 'Misbehavior or harassment',
  technical_bug: 'Technical bug',
  other: 'Other issue',
});

export const COMPLAINT_STATUS = Object.freeze({
  OPEN: 'open',
  INVESTIGATING: 'investigating',
  RESOLVED: 'resolved',
  DISMISSED: 'dismissed',
});
export const COMPLAINT_STATUS_VALUES = Object.freeze(Object.values(COMPLAINT_STATUS));

export const createVerificationSchema = z
  .object({
    targetType: z.enum(VERIFICATION_TARGET_VALUES),
    listingId: objectId.optional(),
    requestedLevel: z.enum(REQUESTABLE_VERIFICATION_LEVELS),
    note: z.string().trim().min(10, 'Add at least 10 characters describing your proof').max(500),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.targetType === VERIFICATION_TARGET.LISTING && !v.listingId) {
      ctx.addIssue({
        code: 'custom',
        path: ['listingId'],
        message: 'Choose which listing to verify',
      });
    }
  });

export const adminReviewVerificationSchema = z
  .object({
    action: z.enum(['approve', 'reject']),
    note: z.string().trim().max(500).default(''),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.action === 'reject' && v.note.length < 5) {
      ctx.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'Explain why this request is rejected (at least 5 characters)',
      });
    }
  });

export const createComplaintSchema = z
  .object({
    reason: z.enum(COMPLAINT_REASON_VALUES, { error: 'Pick a reason' }),
    details: z
      .string()
      .trim()
      .min(10, 'Describe what went wrong (at least 10 characters)')
      .max(1000),
  })
  .strict();

export const createGeneralComplaintSchema = z
  .object({
    reason: z.enum(COMPLAINT_REASON_VALUES, { error: 'Pick a category' }),
    subject: z.string().trim().min(3, 'Enter a short subject (at least 3 characters)').max(120),
    details: z
      .string()
      .trim()
      .min(10, 'Describe what went wrong (at least 10 characters)')
      .max(1000),
    listingId: z.preprocess((v) => (v === '' ? undefined : v), objectId.optional()),
  })
  .strict();

export const adminUpdateComplaintSchema = z
  .object({
    status: z.enum([
      COMPLAINT_STATUS.INVESTIGATING,
      COMPLAINT_STATUS.RESOLVED,
      COMPLAINT_STATUS.DISMISSED,
    ]),
    resolutionNote: z.string().trim().min(5, 'Add a resolution note').max(500),
    archiveListing: z.boolean().default(false),
  })
  .strict();

// ---------------------------------------------------------------- complaint reviews (admin)

/** How complaint statuses read on screen. 'open' is a new complaint nobody has picked up yet. */
export const COMPLAINT_STATUS_LABELS = Object.freeze({
  open: 'Pending',
  investigating: 'In review',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
});

/** Actions an admin can take on what a complaint is about. Account suspension stays on the Users page. */
export const COMPLAINT_ACTIONS = Object.freeze(['warn_owner', 'hide_listing']);
export const COMPLAINT_ACTION_LABELS = Object.freeze({
  warn_owner: 'Warn the listing owner',
  hide_listing: 'Hide the listing',
});

const pageNumber = (fallback, max) =>
  z.coerce.number().int().min(1).max(max).catch(fallback).default(fallback);

export const adminComplaintsQuerySchema = z
  .object({
    status: z.enum(COMPLAINT_STATUS_VALUES).optional(),
    reason: z.enum(COMPLAINT_REASON_VALUES).optional(),
    reporterRole: z.enum(COMPLAINT_REPORTER_ROLES).optional(),
    q: z.string().trim().max(100).optional(),
    page: pageNumber(1, 1000),
    limit: pageNumber(20, 50),
  })
  .strict();

export const adminReviewComplaintSchema = z
  .object({
    status: z.enum(COMPLAINT_STATUS_VALUES),
    // Shown to the person who filed the complaint.
    resolutionNote: z.string().trim().max(500).optional(),
    // Only admins see these.
    internalNote: z.string().trim().max(1000).optional(),
    action: z.enum(COMPLAINT_ACTIONS).optional(),
    warningReason: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const closing = v.status === 'resolved' || v.status === 'dismissed';
    if (closing && (v.resolutionNote ?? '').length < 5) {
      ctx.addIssue({
        code: 'custom',
        path: ['resolutionNote'],
        message: 'Tell the reporter what was decided (at least 5 characters)',
      });
    }
    if (v.action === 'warn_owner' && (v.warningReason ?? '').length < 5) {
      ctx.addIssue({
        code: 'custom',
        path: ['warningReason'],
        message: 'Write the reason for the warning (at least 5 characters)',
      });
    }
  });

// ---------------------------------------------------------------- owner documents & tiers

/** Who posted a listing. Shown as a badge on cards and the detail page. */
export const POSTER_TYPE = Object.freeze({ OWNER: 'owner', AGENT: 'agent' });
export const POSTER_TYPE_VALUES = Object.freeze(Object.values(POSTER_TYPE));
export const POSTER_TYPE_LABELS = Object.freeze({
  owner: 'Direct Owner',
  agent: 'Agent / Caretaker',
});

/** Status of each part of an owner's document verification (identity, ownership proof). */
export const DOC_VERIFICATION_STATUS = Object.freeze({
  UNVERIFIED: 'unverified',
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
});
export const DOC_VERIFICATION_STATUS_VALUES = Object.freeze(Object.values(DOC_VERIFICATION_STATUS));

export const OWNER_VERIFICATION_PARTS = Object.freeze(['identity', 'ownership']);

export const OWNERSHIP_DOC_TYPES = Object.freeze(['electricity_bill', 'holding_tax']);
export const OWNERSHIP_DOC_LABELS = Object.freeze({
  electricity_bill: 'Electricity bill',
  holding_tax: 'Holding tax receipt',
});

/** Document slots an admin can open. Never sent to anyone else. */
export const OWNER_DOCUMENT_KINDS = Object.freeze(['nid_front', 'nid_back', 'selfie', 'ownership']);

/**
 * Simple liveness check: the owner is asked to do one of these in the selfie, and the admin checks
 * the photo matches. A printed or old photo can't follow a prompt picked at random.
 */
export const LIVENESS_PROMPTS = Object.freeze({
  three_fingers: 'Hold up three fingers next to your face',
  thumbs_up: 'Give a thumbs-up next to your face',
  touch_ear: 'Touch your left ear with your left hand',
  paper_tolet: 'Hold a paper with "ToLetBD" and today\'s date written on it',
  look_left: 'Turn your head slightly to the left',
});
export const LIVENESS_PROMPT_KEYS = Object.freeze(Object.keys(LIVENESS_PROMPTS));

/** The badge renters see, worked out from a verification level. */
export const VERIFICATION_TIER = Object.freeze({
  UNVERIFIED: 'unverified',
  ID_VERIFIED: 'id_verified',
  FULLY_VERIFIED: 'fully_verified',
});
export const VERIFICATION_TIER_LABELS = Object.freeze({
  unverified: 'Unverified',
  id_verified: 'ID Verified',
  fully_verified: 'Fully Verified',
});

/** identity → ID Verified; ownership (or a site visit, which needs more) → Fully Verified. */
export function verificationTier(level) {
  if (level === VERIFICATION_LEVEL.IDENTITY) return VERIFICATION_TIER.ID_VERIFIED;
  if (level === VERIFICATION_LEVEL.OWNERSHIP || level === VERIFICATION_LEVEL.SITE_VISIT) {
    return VERIFICATION_TIER.FULLY_VERIFIED;
  }
  return VERIFICATION_TIER.UNVERIFIED;
}

export const ownershipProofSchema = z
  .object({ docType: z.enum(OWNERSHIP_DOC_TYPES, { error: 'Pick the document type' }) })
  .strict();

export const adminReviewOwnerVerificationSchema = z
  .object({
    part: z.enum(OWNER_VERIFICATION_PARTS),
    action: z.enum(['approve', 'reject']),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

// ---------------------------------------------------------------- reviews

export const REVIEW_TAGS = Object.freeze({
  good_water: 'Good water supply',
  responsive_owner: 'Responsive owner',
  smooth_deposit: 'Smooth deposit return',
  safe_area: 'Safe area',
  good_electricity: 'Steady electricity',
  as_described: 'As described',
  maintenance_issues: 'Maintenance issues',
  noisy: 'Noisy',
});
export const REVIEW_TAG_KEYS = Object.freeze(Object.keys(REVIEW_TAGS));

export const createReviewSchema = z
  .object({
    rating: z
      .number({ error: 'Pick a rating' })
      .int()
      .min(1, 'Pick a rating')
      .max(5, 'Pick a rating'),
    comment: z
      .string()
      .trim()
      .min(10, 'Write at least 10 characters')
      .max(1000, 'Keep it under 1000 characters')
      .superRefine((text, ctx) => {
        const kind = findContactInfo(text);
        if (kind) ctx.addIssue({ code: 'custom', message: CONTACT_IN_TEXT_MESSAGE[kind] });
      }),
    tags: z
      .array(z.enum(REVIEW_TAG_KEYS))
      .max(5, 'Pick up to 5 tags')
      .refine((t) => new Set(t).size === t.length, 'Each tag once')
      .default([]),
  })
  .strict();
