/**
 * LOCAL DEVELOPMENT ONLY. Turns off two-factor sign-in for an admin who lost their authenticator app, so the
 * next admin sign-in shows the setup screen (QR code) again. Refuses to run in production.
 * Usage: npm run reset:admin-2fa            (uses SEED_ADMIN_PHONE from server/.env)
 *        npm run reset:admin-2fa 01811111111
 */
import { ROLES, normalizeBdPhone } from '@pp/shared';
import { getEnv } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { AuditLog } from '../modules/audit/audit.model.js';
import { User } from '../modules/users/user.model.js';

async function main() {
  const env = getEnv();
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to reset two-factor sign-in in production');
  }
  const phone = normalizeBdPhone(process.argv[2] || process.env.SEED_ADMIN_PHONE || '');
  if (!phone)
    throw new Error('Give the admin mobile number, or set SEED_ADMIN_PHONE in server/.env');

  await connectDb(env.MONGODB_URI);
  const user = await User.findOne({ phone });
  if (!user || !user.roles.includes(ROLES.ADMIN))
    throw new Error('No admin account with that number');

  await User.updateOne(
    { _id: user._id },
    {
      $set: { 'twoFactor.enabled': false, 'twoFactor.lastUsedStep': 0 },
      $unset: {
        'twoFactor.secretEnc': 1,
        'twoFactor.pendingSecretEnc': 1,
        'twoFactor.enabledAt': 1,
      },
    },
  );
  await AuditLog.create({
    actorId: user._id,
    action: 'auth.two_factor_reset',
    targetType: 'user',
    targetId: user._id.toString(),
    meta: { via: 'reset-admin-2fa script (development)' },
  });
  console.info(`Two-factor sign-in reset for ${user.name}.`);
  console.info(
    'Sign in as admin again: the page will show a QR code to scan with your authenticator app.',
  );
  await disconnectDb();
}

main().catch(async (err) => {
  console.error(err.message);
  await disconnectDb().catch(() => {});
  process.exit(1);
});
