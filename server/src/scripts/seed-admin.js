/**
 * Creates the first administrator, or promotes an existing account. Admins are never created through the API.
 * Usage: set SEED_ADMIN_NAME, SEED_ADMIN_PHONE, SEED_ADMIN_PASSWORD in server/.env, then run: npm run seed:admin
 * The admin sets up two-factor login on first sign-in.
 */
import bcrypt from 'bcrypt';
import { ROLES, normalizeBdPhone, passwordSchema } from '@pp/shared';
import { getEnv } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { AuditLog } from '../modules/audit/audit.model.js';
import { AUDIT_ACTIONS } from '../modules/audit/audit.service.js';
import { User } from '../modules/users/user.model.js';

async function main() {
  const env = getEnv();
  const phone = normalizeBdPhone(process.env.SEED_ADMIN_PHONE || '');
  const name = (process.env.SEED_ADMIN_NAME || 'Platform Admin').trim();
  const password = process.env.SEED_ADMIN_PASSWORD || '';
  if (!phone) throw new Error('SEED_ADMIN_PHONE must be a valid Bangladesh mobile number');
  const pw = passwordSchema.safeParse(password);
  if (!pw.success) throw new Error(`SEED_ADMIN_PASSWORD: ${pw.error.issues[0].message}`);

  await connectDb(env.MONGODB_URI);
  let user = await User.findOne({ phone });
  if (user) {
    const alreadyAdmin = user.roles.includes(ROLES.ADMIN);
    if (!alreadyAdmin) user.roles.push(ROLES.ADMIN);
    user.phoneVerified = true;
    user.phoneVerifiedAt ??= new Date();
    await user.save();
    console.info(
      alreadyAdmin ? 'Admin account already exists.' : 'Existing account promoted to admin.',
    );
  } else {
    user = await User.create({
      name,
      phone,
      passwordHash: await bcrypt.hash(password, env.BCRYPT_ROUNDS),
      roles: [ROLES.USER, ROLES.ADMIN],
      phoneVerified: true,
      phoneVerifiedAt: new Date(),
    });
    console.info('Admin account created.');
  }
  await AuditLog.create({
    actorId: user._id,
    action: AUDIT_ACTIONS.ADMIN_SEEDED,
    targetType: 'user',
    targetId: user._id.toString(),
    meta: { via: 'seed-admin script' },
  });
  console.info('Sign in with this phone; you will be asked to set up two-factor login.');
  await disconnectDb();
}

main().catch(async (err) => {
  console.error(err.message);
  await disconnectDb().catch(() => {});
  process.exit(1);
});
