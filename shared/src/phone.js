/**
 * Bangladesh mobile numbers: 11 digits starting with 01 and an operator digit 3-9
 * (e.g. 017XXXXXXXX). Accepts +8801..., 8801..., 01... with spaces or dashes.
 */
const BD_MOBILE = /^01[3-9]\d{8}$/;

/** Returns the canonical 01XXXXXXXXX form, or null if the input is not a valid BD mobile number. */
export function normalizeBdPhone(input) {
  if (typeof input !== 'string') return null;
  let digits = input.replace(/[\s-]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('880')) digits = digits.slice(2); // 8801XXXXXXXXX -> 01XXXXXXXXX
  return BD_MOBILE.test(digits) ? digits : null;
}

/** Masks a phone number for logs and UI: 01712345678 -> 017******78 */
export function maskPhone(phone) {
  if (typeof phone !== 'string' || phone.length < 6) return '***';
  return `${phone.slice(0, 3)}${'*'.repeat(phone.length - 5)}${phone.slice(-2)}`;
}
