import { Router } from 'express';
import {
  revenueChartQuerySchema,
  revenueLedgerQuerySchema,
  revenueSummaryQuerySchema,
} from '@pp/shared';
import { validate } from '../../middleware/validate.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import * as svc from './revenue.service.js';

/** Mounted at /api/v1/admin/revenue: the admin router in front requires the admin role. */
export const adminRevenueRouter = Router();
adminRevenueRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

adminRevenueRouter.get(
  '/summary',
  validate({ query: revenueSummaryQuerySchema }),
  async (req, res) => {
    res.json(await svc.revenueSummary(req.validated.query));
  },
);

adminRevenueRouter.get('/chart', validate({ query: revenueChartQuerySchema }), async (req, res) => {
  res.json(await svc.revenueChart(req.validated.query));
});

adminRevenueRouter.get(
  '/transactions',
  validate({ query: revenueLedgerQuerySchema }),
  async (req, res) => {
    res.json(await svc.revenueLedger(req.validated.query));
  },
);

adminRevenueRouter.get(
  '/export',
  validate({ query: revenueLedgerQuerySchema }),
  async (req, res) => {
    const csv = await svc.revenueCsv(req.validated.query);
    // Exporting payer contact details is recorded like any other admin access to personal data.
    await audit(req, {
      actorId: req.user._id,
      action: AUDIT_ACTIONS.REVENUE_EXPORTED,
      targetType: 'payment',
      targetId: 'ledger',
      meta: { filters: req.validated.query },
    });
    const day = new Date().toISOString().slice(0, 10);
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="toletbd-revenue-${day}.csv"`);
    res.send(`\uFEFF${csv}`);
  },
);
