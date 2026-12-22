import { getLang, msg } from '@/i18n';

/**
 * The one place for money, number and date formatting in the client. Numbers use the Indian
 * grouping common in Bangladesh (12,34,567); dates read like "5 Jan 2027". With Bangla chosen,
 * digits and month names are Bangla (১২,৩৪,৫৬৭ · ৫ জানু, ২০২৭).
 */
const bn = () => getLang() === 'bn';
const numberLocale = () => (bn() ? 'bn-BD' : 'en-IN');
const dateLocale = () => (bn() ? 'bn-BD' : 'en-GB');

/** 1234567 -> "12,34,567" */
export const formatNumber = (n) => Number(n ?? 0).toLocaleString(numberLocale());

/** 15000 -> "৳15,000" */
export const formatBdt = (n) => `৳${formatNumber(n)}`;

/** A fee that can be free: 0 -> "Free", 50 -> "৳50". */
export const formatPrice = (n) => (n === 0 ? msg('Free') : formatBdt(n));

/**
 * "5 Jan 2027". Options: time (adds "14:30"), year (default true), fallback for a missing date.
 */
export function formatDate(d, { time = false, year = true, fallback = '—' } = {}) {
  if (!d) return fallback;
  return new Date(d).toLocaleString(dateLocale(), {
    day: 'numeric',
    month: 'short',
    ...(year ? { year: 'numeric' } : {}),
    ...(time ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
  });
}

/** "5 Jan 2027, 14:30" (pass { year: false } for "5 Jan, 14:30"). */
export const formatDateTime = (d, opts = {}) => formatDate(d, { ...opts, time: true });

/** "5 Jan" */
export const formatDayMonth = (d) => formatDate(d, { year: false });

/** "January 2027" */
export const formatMonthYear = (d) =>
  d ? new Date(d).toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' }) : '—';

/** "just now", "5 min ago", "3 h ago", "2 days ago", then the date. */
export function timeAgo(iso, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return msg('just now');
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return msg('{minutes} min ago', { minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return msg('{hours} h ago', { hours });
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? msg('1 day ago') : msg('{days} days ago', { days });
  return formatDate(iso);
}
