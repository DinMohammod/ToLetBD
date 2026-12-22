import { z } from 'zod';
import { CONTACT_IN_TEXT_MESSAGE, findContactInfo } from '../listings/contactInfo.js';

export const VISIT_STATUS = Object.freeze({
  PENDING: 'pending',
  APPROVED: 'approved',
  DECLINED: 'declined',
  CANCELLED: 'cancelled',
  COMPLETED: 'completed',
});
export const VISIT_STATUS_VALUES = Object.freeze(Object.values(VISIT_STATUS));

export const VISIT_STATUS_LABELS = Object.freeze({
  pending: { en: 'Waiting for owner', bn: 'মালিকের উত্তরের অপেক্ষায়' },
  approved: { en: 'Approved', bn: 'অনুমোদিত' },
  declined: { en: 'Declined', bn: 'বাতিল হয়েছে' },
  cancelled: { en: 'Cancelled', bn: 'বাতিল করা হয়েছে' },
  completed: { en: 'Completed', bn: 'সম্পন্ন' },
});

export const VISIT_TIME_SLOTS = Object.freeze({
  MORNING: 'morning',
  AFTERNOON: 'afternoon',
  EVENING: 'evening',
});
export const VISIT_TIME_SLOT_VALUES = Object.freeze(Object.values(VISIT_TIME_SLOTS));

export const VISIT_TIME_SLOT_LABELS = Object.freeze({
  morning: { en: 'Morning (9 AM - 12 PM)', bn: 'সকাল (৯টা - ১২টা)' },
  afternoon: { en: 'Afternoon (12 PM - 5 PM)', bn: 'দুপুর / বিকাল (১২টা - ৫টা)' },
  evening: { en: 'Evening (5 PM - 8 PM)', bn: 'সন্ধ্যা (৫টা - ৮টা)' },
});

const noContact = (schema) =>
  schema.superRefine((text, ctx) => {
    if (!text) return;
    const kind = findContactInfo(text);
    if (kind) ctx.addIssue({ code: 'custom', message: CONTACT_IN_TEXT_MESSAGE[kind] });
  });

const isoDate = z
  .string({ error: 'Pick a preferred visit date' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Enter a valid date')
  .refine((s) => s >= new Date().toISOString().slice(0, 10), 'Pick today or a future date');

export const createVisitSchema = z
  .object({
    preferredDate: isoDate,
    timeSlot: z.enum(VISIT_TIME_SLOT_VALUES, { error: 'Pick a time slot' }),
    note: noContact(z.string().trim().max(300, 'Keep it under 300 characters').default('')),
  })
  .strict();

export const ownerVisitActionSchema = z
  .object({
    action: z.enum(['approve', 'decline', 'complete']),
    responseNote: noContact(z.string().trim().max(300, 'Keep it under 300 characters').default('')),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.action === 'decline' && (!v.responseNote || v.responseNote.length < 3)) {
      ctx.addIssue({
        code: 'custom',
        path: ['responseNote'],
        message: 'Tell the renter why you cannot host this visit',
      });
    }
  });
