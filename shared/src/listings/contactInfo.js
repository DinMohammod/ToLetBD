/**
 * Finds contact details hidden in free text (title, description). Owners must not bypass the paid
 * unlock by writing their phone number, email or a link into the public text.
 */

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Converts Bangla digits to Latin digits so one set of patterns covers both. */
export function normalizeDigits(text) {
  return String(text).replace(/[০-৯]/g, (d) => String(BANGLA_DIGITS.indexOf(d)));
}

const SEP = '[\\s.\\-()]*';
const PATTERNS = [
  {
    kind: 'phone',
    // 01XXXXXXXXX with optional +88 and separators between digits, e.g. "017-1234 5678", "+88 01712345678".
    re: new RegExp(
      `(?<!\\d)(?:\\+?${SEP}8${SEP}8${SEP})?0${SEP}1${SEP}[3-9](?:${SEP}\\d){8}(?!\\d)`,
    ),
  },
  // Same number written without the leading 0: "1712345678".
  { kind: 'phone', re: /(?<!\d)1[3-9]\d{8}(?!\d)/ },
  { kind: 'email', re: /[^\s@]+@[^\s@]+\.[a-z]{2,}/i },
  { kind: 'link', re: /(https?:\/\/|www\.)\S+/i },
  { kind: 'link', re: /\b[a-z0-9-]+\.(com|net|org|bd|me|io|xyz|info|link)\b/i },
];

/** Returns 'phone', 'email' or 'link' for the first contact detail found, or null. */
export function findContactInfo(text) {
  if (!text) return null;
  const normalized = normalizeDigits(text);
  return PATTERNS.find(({ re }) => re.test(normalized))?.kind ?? null;
}

export const CONTACT_IN_TEXT_MESSAGE = {
  phone: 'Remove the phone number. Renters see your numbers after they unlock the listing.',
  email: 'Remove the email address. Contact details are shared only after unlock.',
  link: 'Remove the link. Contact details are shared only after unlock.',
};
