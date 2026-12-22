import nodemailer from 'nodemailer';
import { getEnv } from '../../config/env.js';

/**
 * Mail providers share one interface: send({ to, subject, text, html }) -> Promise<void>.
 * "resend" sends through Resend's HTTP API (production), "brevo" through Brevo's HTTP API (free
 * plan, used by the demo site because free hosts block SMTP), "smtp" through Nodemailer, and "console"
 * prints the message in local development when no RESEND_API_KEY is set.
 */

/** In tests, emails are kept here instead of being sent/printed. */
export const testMailOutbox = [];

let testMailFailure = null;
/** Test helper: forces the next mail send in NODE_ENV=test to reject with the given error. */
export function setTestMailFailure(err) {
  testMailFailure = err;
}

const consoleProvider = {
  async send({ to, subject, text, html }) {
    if (getEnv().NODE_ENV === 'test') {
      if (testMailFailure) {
        const err = testMailFailure;
        testMailFailure = null;
        throw err;
      }
      testMailOutbox.push({ to, subject, text, html, at: new Date() });
      return;
    }
    // Development only: printed outside the structured logger on purpose so log redaction stays strict.
    console.info(`[dev MAIL] to ${to} | ${subject}\n${text}`);
  },
};

const RESEND_URL = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 10_000;

const resendProvider = {
  async send({ to, subject, text, html }) {
    const env = getEnv();
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
    if (!res.ok) {
      // The response body can echo the address; keep only the status and Resend's error name.
      let name = '';
      try {
        name = (await res.json())?.name || '';
      } catch {
        // ignore unreadable bodies
      }
      throw new Error(`Resend rejected the email (HTTP ${res.status}${name ? `, ${name}` : ''})`);
    }
  },
};

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/** "ToLetBD <team@example.com>" or "team@example.com" -> { name, email }. */
export function parseSender(from) {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from || '');
  if (m) return { name: m[1].replace(/^"|"$/g, '') || undefined, email: m[2].trim() };
  return { email: String(from || '').trim() };
}

const brevoProvider = {
  async send({ to, subject, text, html }) {
    const env = getEnv();
    const res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': env.BREVO_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: parseSender(env.EMAIL_FROM),
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
    if (!res.ok) {
      // Keep only the status and Brevo's error code: the body can echo the address.
      let code = '';
      try {
        code = (await res.json())?.code || '';
      } catch {
        // ignore unreadable bodies
      }
      throw new Error(`Brevo rejected the email (HTTP ${res.status}${code ? `, ${code}` : ''})`);
    }
  },
};

const smtpProvider = {
  async send({ to, subject, text, html }) {
    const env = getEnv();
    if (!env.SMTP_HOST) {
      throw new Error('SMTP_HOST is required when MAIL_PROVIDER=smtp');
    }
    if (env.SMTP_USER && !env.SMTP_PASS) {
      throw new Error('SMTP_PASS is required when SMTP_USER is set');
    }
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE === 'true' || env.SMTP_PORT === 465,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
    });
    const info = await transporter.sendMail({ from: env.EMAIL_FROM, to, subject, text, html });
    if (Array.isArray(info.rejected) && info.rejected.length > 0) {
      throw new Error('Recipient rejected by SMTP server');
    }
  },
};

export function getMailProvider() {
  switch (getEnv().MAIL_PROVIDER) {
    case 'resend':
      return resendProvider;
    case 'brevo':
      return brevoProvider;
    case 'smtp':
      return smtpProvider;
    case 'console':
    default:
      return consoleProvider;
  }
}

const escapeHtml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const CODE_EMAILS = {
  verify_email: {
    subject: 'Your ToLetBD verification code',
    heading: 'Confirm your email address',
    intro: 'Use this code to confirm your email address and finish creating your ToLetBD account.',
    ignore: 'If you did not sign up, you can safely ignore this email.',
  },
  reset_password: {
    subject: 'Your ToLetBD password reset code',
    heading: 'Reset your password',
    intro: 'Use this code to set a new password for your ToLetBD account.',
    ignore:
      'If you did not ask to reset your password, ignore this email. Your password stays the same.',
  },
};

/** Sends a one-time code by email. purpose: 'verify_email' | 'reset_password'. */
export async function sendCodeEmail({ to, name, code, purpose, expiresInMinutes }) {
  const copy = CODE_EMAILS[purpose];
  if (!copy) throw new Error(`Unknown email code purpose: ${purpose}`);
  const greeting = name ? `Hello ${name},` : 'Hello,';
  const text = `${greeting}\n\n${copy.intro}\n\nYour code: ${code}\n\nIt expires in ${expiresInMinutes} minutes. Never share this code with anyone; ToLetBD staff will never ask for it.\n\n${copy.ignore}`;
  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px;">
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#18181b;">${copy.heading}</h1>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#3f3f46;">${escapeHtml(greeting)}</p>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#3f3f46;">${copy.intro}</p>
          <p style="margin:0 0 20px;padding:14px 0;text-align:center;font-size:30px;font-weight:700;letter-spacing:8px;color:#0f766e;background:#f0fdfa;border-radius:8px;">${escapeHtml(code)}</p>
          <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#3f3f46;">
            It expires in ${expiresInMinutes} minutes. Never share this code with anyone; ToLetBD staff will never ask for it.
          </p>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">${copy.ignore}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  await getMailProvider().send({ to, subject: copy.subject, text, html });
}
