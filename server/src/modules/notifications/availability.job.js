import mongoose from 'mongoose';
import { getEnv } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { getMailProvider } from '../../providers/mail/index.js';
import { Listing } from '../listings/listing.model.js';
import { User } from '../users/user.model.js';
import { AvailabilityNotification } from './notification.model.js';

const INTERVAL_MS = 60 * 1000;
const BATCH = 50;

const escapeHtml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

async function sendCheckEmail(owner, listing) {
  const title = listing?.title || 'your property';
  const url = `${getEnv().APP_URL}/owner`;
  const subject = `Is "${title}" still available? - ToLetBD`;
  const text = `Hello ${owner.name || ''},\n\nSomeone unlocked the contact details of "${title}" two hours ago.\nIs it still available? Open your dashboard and tap "Still available" or "Already rented":\n${url}\n\nRented properties are taken out of search straight away, so renters don't call about them.`;
  const html = `<p>Hello ${escapeHtml(owner.name || '')},</p>
<p>Someone unlocked the contact details of <strong>${escapeHtml(title)}</strong> two hours ago.</p>
<p>Is it still available? Open your dashboard and tap <strong>Still available</strong> or <strong>Already rented</strong>:</p>
<p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>
<p style="color:#71717a;font-size:12px">Rented properties are taken out of search straight away, so renters don't call about them.</p>`;
  await getMailProvider().send({ to: owner.email, subject, text, html });
}

/**
 * Emails owners the "still available?" check-ins that are due. The check-ins are stored in MongoDB
 * (scheduled 2 hours after each unlock), so nothing is lost when the server restarts. Each one is
 * claimed atomically before sending, so two servers never email the same owner twice.
 * The in-app notification shows on the owner dashboard whether or not an email goes out.
 */
export async function runDueAvailabilityEmails(now = new Date()) {
  let handled = 0;
  for (let i = 0; i < BATCH; i += 1) {
    const n = await AvailabilityNotification.findOneAndUpdate(
      { status: 'pending', emailedAt: null, notifyAt: mongoose.trusted({ $lte: now }) },
      { $set: { emailedAt: now } },
      { sort: { notifyAt: 1 }, returnDocument: 'after' },
    ).lean();
    if (!n) break;
    handled += 1;
    const [owner, listing] = await Promise.all([
      User.findById(n.owner).select('name email emailVerified').lean(),
      Listing.findById(n.listing).select('title').lean(),
    ]);
    let result = 'skipped';
    if (owner?.email && owner.emailVerified) {
      try {
        await sendCheckEmail(owner, listing);
        result = 'sent';
      } catch (err) {
        result = 'failed';
        logger.warn({ err, notification: n._id.toString() }, 'Availability email failed');
      }
    }
    await AvailabilityNotification.updateOne({ _id: n._id }, { $set: { emailResult: result } });
  }
  return handled;
}

/** Runs the check every minute. Returns a stop function. Not started in tests. */
export function startAvailabilityJob() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const count = await runDueAvailabilityEmails();
      if (count) logger.info({ count }, 'Availability check-ins handled');
    } catch (err) {
      logger.error({ err }, 'Availability job failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, INTERVAL_MS);
  timer.unref();
  tick();
  return () => clearInterval(timer);
}
