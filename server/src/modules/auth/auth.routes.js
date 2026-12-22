import { Router } from 'express';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  requestOtpSchema,
  resendEmailSchema,
  resetPasswordSchema,
  twoFactorChallengeSchema,
  twoFactorSetupSchema,
  verifyEmailSchema,
  verifyPhoneSchema,
} from '@pp/shared';
import { requireAuth } from '../../middleware/auth.js';
import { authLimiter, codeSendLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { AUDIT_ACTIONS, audit } from '../audit/audit.service.js';
import * as auth from './auth.service.js';
import { revokeRefreshToken, rotateSession } from './session.service.js';
import { REFRESH_COOKIE, refreshCookieOptions } from './tokens.js';

/** Sends a login result: the refresh token goes only into an httpOnly cookie, never into JSON. */
function sendAuthResult(res, result, status = 200) {
  if (result.refreshToken) {
    res.cookie(REFRESH_COOKIE, result.refreshToken, refreshCookieOptions());
    return res.status(status).json({ accessToken: result.accessToken, user: result.user });
  }
  return res.status(status).json(result); // two-factor step: { twoFactorRequired | twoFactorSetupRequired, challengeToken }
}

function clearRefreshCookie(res) {
  const { maxAge: _maxAge, ...opts } = refreshCookieOptions();
  res.clearCookie(REFRESH_COOKIE, opts);
}

export function authRouter({ rateLimits = true } = {}) {
  const router = Router();
  const limited = rateLimits ? [authLimiter()] : [];
  // Routes that email a code also count against a per-IP hourly limit.
  const sendsCode = rateLimits ? [...limited, codeSendLimiter()] : [];

  router.post('/register', ...sendsCode, validate({ body: registerSchema }), async (req, res) => {
    const result = await auth.register(req.body, req);
    res
      .status(201)
      .json({ user: result.user, verification: result.verification, next: 'verify_email' });
  });

  router.post(
    '/verify-email',
    ...limited,
    validate({ body: verifyEmailSchema }),
    async (req, res) => {
      // Confirming the code signs the person in (admins still go through two-factor login).
      sendAuthResult(res, await auth.verifyEmail(req.body, req));
    },
  );

  router.post(
    '/email/resend',
    ...sendsCode,
    validate({ body: resendEmailSchema }),
    async (req, res) => {
      const verification = await auth.resendEmailVerification(req.body);
      res.json({
        message: 'If this email is waiting for confirmation, we have sent a new code.',
        verification,
      });
    },
  );

  router.post(
    '/otp/request',
    ...limited,
    validate({ body: requestOtpSchema }),
    async (req, res) => {
      const otp = await auth.requestOtp(req.body);
      res.json({ message: 'If this number can receive a code, we have sent one.', otp });
    },
  );

  router.post(
    '/verify-phone',
    ...limited,
    validate({ body: verifyPhoneSchema }),
    async (req, res) => {
      sendAuthResult(res, await auth.verifyPhone(req.body, req));
    },
  );

  router.post('/login', ...limited, validate({ body: loginSchema }), async (req, res) => {
    sendAuthResult(res, await auth.login(req.body, req));
  });

  router.post(
    '/2fa/setup',
    ...limited,
    validate({ body: twoFactorSetupSchema }),
    async (req, res) => {
      res.json(await auth.startTwoFactorSetup(req.body));
    },
  );

  router.post(
    '/2fa/enable',
    ...limited,
    validate({ body: twoFactorChallengeSchema }),
    async (req, res) => {
      sendAuthResult(res, await auth.enableTwoFactor(req.body, req));
    },
  );

  router.post(
    '/2fa/verify',
    ...limited,
    validate({ body: twoFactorChallengeSchema }),
    async (req, res) => {
      sendAuthResult(res, await auth.verifyTwoFactor(req.body, req));
    },
  );

  router.post('/refresh', async (req, res) => {
    try {
      sendAuthResult(res, await rotateSession(req.cookies?.[REFRESH_COOKIE], req));
    } catch (err) {
      clearRefreshCookie(res);
      throw err;
    }
  });

  router.post('/logout', async (req, res) => {
    const revoked = await revokeRefreshToken(req.cookies?.[REFRESH_COOKIE]);
    if (revoked) {
      await audit(req, {
        actorId: revoked.userId,
        action: AUDIT_ACTIONS.LOGOUT,
        targetType: 'user',
        targetId: revoked.userId,
      });
    }
    clearRefreshCookie(res);
    res.status(204).end();
  });

  router.post(
    '/password/forgot',
    ...sendsCode,
    validate({ body: forgotPasswordSchema }),
    async (req, res) => {
      const verification = await auth.forgotPassword(req.body);
      res.json({
        message: 'If an account uses this email, we have sent a password reset code.',
        verification,
      });
    },
  );

  router.post(
    '/password/reset',
    ...limited,
    validate({ body: resetPasswordSchema }),
    async (req, res) => {
      await auth.resetPassword(req.body, req);
      clearRefreshCookie(res);
      res.json({ message: 'Password updated. Please sign in with your new password.' });
    },
  );

  router.post(
    '/password/change',
    requireAuth,
    validate({ body: changePasswordSchema }),
    async (req, res) => {
      sendAuthResult(res, await auth.changePassword(req.user._id, req.body, req));
    },
  );

  router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

  return router;
}
