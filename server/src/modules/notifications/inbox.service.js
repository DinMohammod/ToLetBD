import mongoose from 'mongoose';
import { notFound } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { Notification } from './inbox.model.js';

const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(id) : null);

/** Only in-app paths: "/complaints", "/dashboard#visits". Never "//host" or "https://...". */
const safeLink = (link) =>
  typeof link === 'string' && /^\/(?!\/)[\w\-./#?=&%]*$/.test(link) ? link : null;

const clip = (text, max) => {
  const s = String(text ?? '').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

/**
 * Adds a notification to someone's inbox. Never throws: a failure is logged and null returned, so
 * the request that triggered it (a complaint review, a visit response) still succeeds.
 */
export async function createNotification({ recipient, type, title, message = '', link, metadata }) {
  try {
    if (!recipient) return null;
    return await Notification.create({
      recipient,
      type,
      title: clip(title, 120),
      message: clip(message, 500),
      link: safeLink(link),
      metadata: metadata ?? {},
    });
  } catch (err) {
    logger.warn({ err, type }, 'Could not create notification');
    return null;
  }
}

const format = (n) => ({
  id: n._id.toString(),
  type: n.type,
  title: n.title,
  message: n.message,
  link: n.link,
  isRead: n.isRead,
  readAt: n.readAt,
  createdAt: n.createdAt,
});

/** The signed-in user's own notifications, newest first, with their unread count. */
export async function listMyNotifications(user, { page = 1, limit = 20 } = {}) {
  const mine = { recipient: user._id };
  const [rows, total, unreadCount] = await Promise.all([
    Notification.find(mine)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments(mine),
    Notification.countDocuments({ ...mine, isRead: false }),
  ]);
  return { items: rows.map(format), page, limit, total, unreadCount };
}

export const countMyUnread = (user) =>
  Notification.countDocuments({ recipient: user._id, isRead: false });

/** Marks one of the user's own notifications read. Someone else's id is simply "not found". */
export async function markRead(user, id) {
  const _id = oid(id);
  const mine = _id && { _id, recipient: user._id };
  const doc =
    mine &&
    ((await Notification.findOneAndUpdate(
      { ...mine, isRead: false },
      { $set: { isRead: true, readAt: new Date() } },
      { returnDocument: 'after' },
    ).lean()) ??
      (await Notification.findOne(mine).lean())); // already read: unchanged
  if (!doc) throw notFound('Notification not found');
  return { notification: format(doc), unreadCount: await countMyUnread(user) };
}

export async function markAllRead(user) {
  const res = await Notification.updateMany(
    { recipient: user._id, isRead: false },
    { $set: { isRead: true, readAt: new Date() } },
  );
  return { updated: res.modifiedCount, unreadCount: 0 };
}
