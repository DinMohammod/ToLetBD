import express, { Router } from 'express';
import { z } from 'zod';
import { mockCompletePaymentSchema } from '@pp/shared';
import { getEnv } from '../../config/env.js';
import { SEEKER_ONLY_MESSAGES, requireAuth, requireSeeker } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as svc from './payment.service.js';

const listingIdParams = z.object({ listingId: z.string().regex(/^[a-f0-9]{24}$/, 'Not found') });
const tranIdParams = z.object({ tranId: z.string().trim().min(6).max(64) });
const formParser = express.urlencoded({ extended: false });

export const paymentsRouter = Router();

paymentsRouter.post(
  '/unlock/:listingId',
  requireAuth,
  requireSeeker(SEEKER_ONLY_MESSAGES.unlock),
  validate({ params: listingIdParams }),
  async (req, res) => {
    const result = await svc.startUnlockPayment(req.user, req.validated.params.listingId, req);
    const status = result.payment ? 201 : 200;
    res.status(status).json(result);
  },
);

paymentsRouter.get('/unlocks', requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: await svc.listMyUnlocks(req.user) });
});

paymentsRouter.get('/my', requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ items: await svc.listMyPayments(req.user) });
});

paymentsRouter.get(
  '/mock/:tranId',
  requireAuth,
  validate({ params: tranIdParams }),
  async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ payment: await svc.getMockPayment(req.user, req.validated.params.tranId) });
  },
);

paymentsRouter.post(
  '/mock/:tranId/complete',
  requireAuth,
  validate({ params: tranIdParams, body: mockCompletePaymentSchema }),
  async (req, res) => {
    res.json(await svc.completeMockPayment(req.user, req.validated.params.tranId, req.body, req));
  },
);

for (const kind of ['success', 'fail', 'cancel']) {
  paymentsRouter.post(`/sslcommerz/${kind}`, formParser, async (req, res) => {
    const appUrl = getEnv().APP_URL.replace(/\/$/, '');
    try {
      const result = await svc.handleSslcommerzCallback(kind, req.body, req);
      const qs = result.status === 'paid' ? 'success' : result.status;
      // Plan payments return to the credit wallet; unlock payments to the listing.
      const target =
        {
          subscription: '/dashboard#wallet',
          owner_subscription: '/owner/subscription',
          featured: '/owner/listings',
          category_pack: '/dashboard',
        }[result.kind] ?? `/listings/${result.listingId}`;
      const [pathPart, hash] = target.split('#');
      res.redirect(303, `${appUrl}${pathPart}?payment=${qs}${hash ? `#${hash}` : ''}`);
    } catch {
      res.redirect(303, `${appUrl}/listings?payment=failed`);
    }
  });
}

paymentsRouter.post('/sslcommerz/ipn', formParser, async (req, res) => {
  await svc.handleSslcommerzCallback('ipn', req.body, req);
  res.status(200).json({ ok: true });
});
