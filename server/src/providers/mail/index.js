import nodemailer from 'nodemailer';
import { getEnv } from '../../config/env.js';

/**
 * Mail providers share one interface: send({ to, subject, text, html, verifyUrl }) -> Promise<void>.
 * "console" prints the verification link in development; "smtp" sends real email via Nodemailer.
 */

/** In tests, emails are kept here instead of being sent/printed. */
export const testMailOutbox = [];

let testMailFailure = null;
/** Test helper: forces the next mail send in NODE_ENV=test to reject with the given error. */
export function setTestMailFailure(err) {
  testMailFailure = err;
}

const consoleProvider = {
  async send({ to, subject, text, html, verifyUrl }) {
    if (getEnv().NODE_ENV === 'test') {
      if (testMailFailure) {
        const err = testMailFailure;
        testMailFailure = null;
        throw err;
      }
      testMailOutbox.push({ to, subject, text, html, verifyUrl, at: new Date() });
      return;
    }
    // Development only: printed outside the structured logger on purpose so log redaction stays strict.
    console.info(`[dev MAIL] to ${to} | ${subject}\n  Verify link: ${verifyUrl || text}`);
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
    const info = await transporter.sendMail({
      from: env.MAIL_FROM,
      to,
      subject,
      text,
      html,
    });
    if (Array.isArray(info.rejected) && info.rejected.length > 0) {
      throw new Error(`Recipient rejected by SMTP server: ${info.rejected.join(', ')}`);
    }
  },
};

export function getMailProvider() {
  switch (getEnv().MAIL_PROVIDER) {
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

export async function sendVerificationEmail({ to, name, verifyUrl }) {
  const safeName = name ? ` ${name}` : '';
  const htmlName = name ? ` ${escapeHtml(name)}` : '';
  const htmlUrl = escapeHtml(verifyUrl);
  const subject = 'Confirm your email address - ToLetBD';
  const text = `Hello${safeName},\n\nPlease confirm your email address to complete your ToLetBD account creation:\n${verifyUrl}\n\nThis link expires in 30 minutes. If you did not sign up, you can ignore this email.`;
  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px;">
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#18181b;">Confirm your email address</h1>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#3f3f46;">Hello${htmlName},</p>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#3f3f46;">
            Please confirm your email address to complete your <strong>ToLetBD</strong> account creation.
          </p>
          <p style="margin:0 0 24px;">
            <a href="${htmlUrl}" style="display:inline-block;padding:12px 20px;background:#0f766e;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;border-radius:8px;">Confirm email address</a>
          </p>
          <p style="margin:0 0 8px;font-size:12px;color:#71717a;">Or copy and paste this link into your browser:</p>
          <p style="margin:0 0 20px;font-size:12px;word-break:break-all;color:#0f766e;">${htmlUrl}</p>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">
            This link expires in 30 minutes. If you did not create an account, you can safely ignore this email.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  await getMailProvider().send({ to, subject, text, html, verifyUrl });
}
