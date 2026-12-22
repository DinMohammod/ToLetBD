# ToLetBD

A trusted, verified property rental marketplace for Bangladesh. Anyone can browse full property details for free;
people looking for a place pay a small one-time fee (BDT) to unlock an owner's phone numbers and exact location,
then deal directly with the owner. Owners list homes, shops, offices, event venues and billboards, and are verified
with their NID and ownership documents.

> **বাংলায় সংক্ষেপে:** ToLetBD হলো বাংলাদেশের যাচাই করা ভাড়ার প্রপার্টির মার্কেটপ্লেস। সবাই বিনামূল্যে সব তথ্য দেখতে
> পারেন; মালিকের ফোন নম্বর ও সঠিক ঠিকানা দেখতে একবার ছোট একটি ফি দিতে হয়। সাইটটি বাংলা ও ইংরেজি দুই ভাষাতেই চলে।
> কোথায় কী আছে জানতে [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), কাজ শুরু করতে [CONTRIBUTING.md](CONTRIBUTING.md) দেখুন।

## What it does

- **Seekers (users):** search and filter listings, unlock contact details (single unlock or a category pack),
  request free visits, save listings, leave reviews, file complaints, get in-app notifications.
- **Owners and agents:** create listings with photos and a map pin, keep contact details private until unlocked,
  verify their NID and ownership, answer visit requests, choose an owner plan, boost listings.
- **Admins (two-factor sign-in):** review listings, verifications and complaints, manage users, catalog, areas,
  prices and plans, and see revenue. Every admin action is audited.
- **Built in:** email-code sign-up and password reset (SMS postponed), Bangla / English interface, SEO tags,
  sitemap and share-link previews, encrypted private data.

## Tech stack

| Part     | What                                                                    | Folder                         |
| -------- | ----------------------------------------------------------------------- | ------------------------------ |
| Web app  | React 19, Vite, Tailwind CSS 4, shadcn/ui, React Router, TanStack Query | `client/`                      |
| API      | Node.js, Express 5, MongoDB with Mongoose 9, JWT, bcrypt, Zod           | `server/`                      |
| Shared   | Zod schemas and constants used by both sides, so the rules always match | `shared/`                      |
| Payments | SSLCommerz (a mock checkout in development)                             | `server/src/providers/payment` |
| Email    | Resend (printed to the console in development)                          | `server/src/providers/mail`    |

The three folders are npm workspaces in one repository: one `npm install` at the top installs everything.

## Quick start

**Needs:** Node.js 20.19 or newer (22 LTS recommended), and MongoDB **running as a replica set** (payments use
transactions). Either a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster of your own, or a local
`mongod --replSet rs0 --dbpath <folder>` followed once by `rs.initiate()` in `mongosh`.

```bash
npm install
cp server/.env.example server/.env    # then fill it in (see below)
npm run seed:admin                    # optional: create the first admin
npm run dev
```

- Web app: http://localhost:5173
- API: http://localhost:4000/api/v1 (health check: `/api/v1/health`)

### `server/.env`

Every setting is explained in [`server/.env.example`](server/.env.example). For local development you need:

- `MONGODB_URI`: **your own** database (each team member uses their own; never share production credentials).
- `JWT_ACCESS_SECRET`, `JWT_CHALLENGE_SECRET`, `OTP_PEPPER`: different random strings, 32+ characters:
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
- `FIELD_ENCRYPTION_KEY`: 64 hex characters:
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- Leave `RESEND_API_KEY` empty: sign-up codes are then printed in the server log and shown on the verify screen.

**Never commit `server/.env`** (it is in `.gitignore`).

## Scripts

| Command                   | What it does                                                                 |
| ------------------------- | ---------------------------------------------------------------------------- |
| `npm run dev`             | API and web app together, reloading on changes                               |
| `npm test`                | Shared and server tests against an in-memory MongoDB (no database needed)    |
| `npm run lint`            | ESLint                                                                       |
| `npm run format:check`    | Prettier check (`npm run format` fixes)                                      |
| `npm run build`           | Production build of the web app into `client/dist`                           |
| `npm run i18n:check`      | Lists any interface text that has no Bangla translation yet                  |
| `npm run seed:admin`      | Create or promote the admin from `SEED_ADMIN_*` in `server/.env`             |
| `npm run reset:admin-2fa` | Reset an admin's authenticator setup (development)                           |
| `npm run seed:listings`   | Demo owners and sample listings (development only; refuses remote databases) |

The first `npm test` downloads a MongoDB 7.0 binary (about 600 MB) once.

## Documentation

| Document                                     | Read it for                                                    |
| -------------------------------------------- | -------------------------------------------------------------- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Where everything lives, how a request flows, key design rules  |
| [docs/API.md](docs/API.md)                   | Every API endpoint, grouped by who uses it, linked to its code |
| [docs/decisions.md](docs/decisions.md)       | Why things are the way they are (numbered decisions)           |
| [docs/DEPLOY-DEMO.md](docs/DEPLOY-DEMO.md)   | Put the free demo site online (Bangla, step by step)           |
| [CONTRIBUTING.md](CONTRIBUTING.md)           | Setting up, branches, pull requests, checks, translation rules |

## Status

Working and tested in development. A free demo copy can be put online with [docs/DEPLOY-DEMO.md](docs/DEPLOY-DEMO.md)
(simulated payments, `APP_ENV=staging`). Before the live site:

- **Photo storage:** set `STORAGE_DRIVER=cloudinary` and the `CLOUDINARY_*` settings (disk storage is refused).
- **Payments:** set `PAYMENT_PROVIDER=sslcommerz` and the `SSLCOMMERZ_*` settings.
- **Email:** set `RESEND_API_KEY` and `EMAIL_FROM` (a verified sending domain).
- **SMS:** postponed by decision; phone numbers are kept as unverified contact numbers until a Bangladeshi SMS
  gateway is added (see `server/src/providers/sms`).
