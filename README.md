# ToLetBD

Property information and rental connection platform for Bangladesh. Users browse listings for free and pay
(BDT, through SSLCommerz) to unlock an owner's contact details and exact location. The platform is not a
broker: rent agreements are made directly between owner and renter.

This repository is being built module by module. **Done so far: M0 (foundation), M1 (auth and roles), M2 (categories and dynamic forms), M3 (listings and locations), M4 (search and public view), M5 (pricing), M6 (unlock and payments), M7 (visit requests), M8 (availability notifications), M9 (verification and complaints), M10 (user dashboard and bookmarks), M11 (owner dashboard and listing analytics), and M12 (admin dashboard and full admin tools).**

| Part     | Stack                                                                   |
| -------- | ----------------------------------------------------------------------- |
| `client` | React 19, Vite, Tailwind CSS 4, shadcn/ui, React Router, TanStack Query |
| `server` | Node.js, Express 5, MongoDB with Mongoose 9, JWT, bcrypt                |
| `shared` | Zod schemas and constants used by both sides, so validation rules match |

## Requirements

- Node.js 20.19 or newer (22 LTS recommended)
- MongoDB **running as a replica set**. Payments (module M6) need transactions, which MongoDB only allows on a
  replica set. Either:
  - **MongoDB Atlas**: any cluster, including the free one, is already a replica set; or
  - **Local**: start `mongod --replSet rs0 --dbpath <folder>`, then run `rs.initiate()` once in `mongosh`.

## Setup

```bash
npm install
cp server/.env.example server/.env
```

Fill in `server/.env`:

- `MONGODB_URI`: your replica set connection string.
- `JWT_ACCESS_SECRET`, `JWT_CHALLENGE_SECRET`, `OTP_PEPPER`: different random strings, 32+ characters each:
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
- `FIELD_ENCRYPTION_KEY`: 64 hex characters:
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

Create the first admin (set `SEED_ADMIN_NAME`, `SEED_ADMIN_PHONE`, `SEED_ADMIN_PASSWORD` in `server/.env` first):

```bash
npm run seed:admin
```

Admins cannot be created through the API. On first sign-in the admin must set up an authenticator app.

## Run

```bash
npm run dev
```

- Web app: http://localhost:5173 (Vite proxies `/api` to the server, so the refresh cookie stays same-origin)
- API: http://localhost:4000/api/v1 (health check at `/api/v1/health`)

With `SMS_PROVIDER=console`, verification codes are printed in the server log instead of being sent. The server
refuses to start with the console provider when `NODE_ENV=production`; a real SMS gateway is wired up before
launch (provider still to be chosen).

## Scripts

| Command                   | What it does                                                             |
| ------------------------- | ------------------------------------------------------------------------ |
| `npm run dev`             | Server and client together, with reload                                  |
| `npm test`                | Shared and server tests (starts an in-memory MongoDB replica set)        |
| `npm run lint`            | ESLint                                                                   |
| `npm run format:check`    | Prettier check (`npm run format` to fix)                                 |
| `npm run build`           | Production build of the client into `client/dist`                        |
| `npm run seed:admin`      | Create or promote the admin from `SEED_ADMIN_*`                          |
| `npm run reset:admin-2fa` | Reset an admin's 2FA secret in development (re-setup QR on next sign-in) |
| `npm run seed:listings`   | Seed demo owners and sample listings (development only)                  |

The first `npm test` downloads a MongoDB 7.0 binary (about 600 MB) into `~/.cache/mongodb-binaries`.

## API

Postman collection: [`postman/property-platform.postman_collection.json`](postman/property-platform.postman_collection.json).
Errors always look like `{ "error": { "code": "...", "message": "...", "details": [] } }`; codes are listed in
[`shared/src/constants.js`](shared/src/constants.js).

| Method | Path                                                                  | Who                     | Notes                                                                                                                                                                                                               |
| ------ | --------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health`                                                             | anyone                  | 503 when the database is down                                                                                                                                                                                       |
| POST   | `/auth/register`                                                      | anyone                  | `accountType`: `user` or `owner`; sends a code                                                                                                                                                                      |
| POST   | `/auth/otp/request`                                                   | anyone                  | `verify_phone` or `reset_password`; same answer for unknown numbers                                                                                                                                                 |
| POST   | `/auth/verify-phone`                                                  | anyone                  | starts a session                                                                                                                                                                                                    |
| POST   | `/auth/login`                                                         | anyone                  | phone must be verified; admins get a 2FA step                                                                                                                                                                       |
| POST   | `/auth/2fa/setup`, `/2fa/enable`, `/2fa/verify`                       | admin (challenge token) | authenticator app (TOTP)                                                                                                                                                                                            |
| POST   | `/auth/refresh`                                                       | cookie                  | rotates the refresh token                                                                                                                                                                                           |
| POST   | `/auth/logout`                                                        | cookie                  |                                                                                                                                                                                                                     |
| POST   | `/auth/password/reset`                                                | anyone                  | with a `reset_password` code; signs out every device                                                                                                                                                                |
| POST   | `/auth/password/change`                                               | signed in               | signs out other devices                                                                                                                                                                                             |
| GET    | `/auth/me`, `/users/me`                                               | signed in               |                                                                                                                                                                                                                     |
| PATCH  | `/users/me`                                                           | signed in               | name                                                                                                                                                                                                                |
| PATCH  | `/users/me/contact`                                                   | owner / agent           | save owner Normal Phone and WhatsApp numbers (BD format); audited                                                                                                                                                   |
| POST   | `/users/me/become-owner`                                              | signed in               | adds the owner role                                                                                                                                                                                                 |
| GET    | `/admin/users`, `/admin/users/:id`                                    | admin                   | search, role and status filters                                                                                                                                                                                     |
| PATCH  | `/admin/users/:id/roles`                                              | admin                   | reason required; audited                                                                                                                                                                                            |
| PATCH  | `/admin/users/:id/status`                                             | admin                   | suspend or reactivate; reason required; audited                                                                                                                                                                     |
| GET    | `/admin/audit-logs`                                                   | admin                   |                                                                                                                                                                                                                     |
| GET    | `/catalog`, `/catalog/:key/form`                                      | public                  | active categories; current form (never address or contact fields)                                                                                                                                                   |
| GET    | `/admin/catalog`, `/admin/catalog/subcategories/:key`                 | admin                   | includes hidden items and form versions                                                                                                                                                                             |
| PATCH  | `/admin/catalog/categories/:key`, `/admin/catalog/subcategories/:key` | admin                   | on/off, order, rent units; audited                                                                                                                                                                                  |
| PUT    | `/admin/catalog/subcategories/:key/form`                              | admin                   | new form version; `expectedVersion` and note required; audited                                                                                                                                                      |
| GET    | `/admin/catalog/subcategories/:key/versions[/:version]`               | admin                   | version history                                                                                                                                                                                                     |
| GET    | `/locations`                                                          | public                  | divisions, or children of `?parent=<key>`                                                                                                                                                                           |
| GET    | `/admin/locations`                                                    | admin                   | includes hidden places                                                                                                                                                                                              |
| POST   | `/admin/locations`                                                    | admin                   | add upazila or area; audited                                                                                                                                                                                        |
| PATCH  | `/admin/locations/:key`                                               | admin                   | rename or show/hide a place; audited                                                                                                                                                                                |
| GET    | `/listings`, `/listings/:id`                                          | public                  | search, filters (`q`, `category`, `subcategory`, `location`, `minRent`, `maxRent`, `availability`, `bedrooms`, `furnishing`, `tenantType`, `gender`, `sort`), pagination; never exposes private contact/address/geo |
| GET    | `/owner/listings`, `/owner/listings/:id`                              | owner / agent           | own listings including encrypted vault values                                                                                                                                                                       |
| GET    | `/owner/listings/eligibility`                                         | owner / agent           | checks Normal Phone, WhatsApp Phone, and approved Owner Verification status                                                                                                                                         |
| POST   | `/owner/listings`                                                     | owner / agent           | create a draft listing                                                                                                                                                                                              |
| PATCH  | `/owner/listings/:id`                                                 | owner / agent           | update listing fields (live/pending edits return to review)                                                                                                                                                         |
| DELETE | `/owner/listings/:id`                                                 | owner / agent           | delete a draft or never-published rejected listing                                                                                                                                                                  |
| PUT    | `/owner/listings/:id/private`                                         | owner / agent           | set 2 phones (1+ WhatsApp), exact address, and map pin (encrypted)                                                                                                                                                  |
| POST   | `/owner/listings/:id/photos`                                          | owner / agent           | upload one photo (`photo`); strips EXIF/GPS, saves WebP + thumb                                                                                                                                                     |
| PUT    | `/owner/listings/:id/photos/order`                                    | owner / agent           | reorder listing photos                                                                                                                                                                                              |
| DELETE | `/owner/listings/:id/photos/:photoId`                                 | owner / agent           | remove a photo                                                                                                                                                                                                      |
| POST   | `/owner/listings/:id/submit`                                          | owner / agent           | submit complete draft/rejected listing for admin review                                                                                                                                                             |
| PATCH  | `/owner/listings/:id/availability`                                    | owner / agent           | set `available`, `under_discussion`, or `rented`                                                                                                                                                                    |
| POST   | `/owner/listings/:id/archive`, `/restore`                             | owner / agent           | hide or restore a listing                                                                                                                                                                                           |
| GET    | `/admin/listings`, `/admin/listings/:id`                              | admin                   | review queue and full detail (private view is audited)                                                                                                                                                              |
| POST   | `/admin/listings/:id/approve`, `/reject`                              | admin                   | revision-checked approve or reject with reason; audited                                                                                                                                                             |
| PATCH  | `/admin/listings/:id/availability`                                    | admin                   | update listing availability (`available`, `under_discussion`, `rented`); audited                                                                                                                                    |
| GET    | `/pricing`                                                            | public                  | one-time BDT unlock fees per active subcategory                                                                                                                                                                     |
| GET    | `/admin/pricing`, `/admin/pricing/:key/history`                       | admin                   | all unlock fees and full version history                                                                                                                                                                            |
| PATCH  | `/admin/pricing/:key`                                                 | admin                   | update unlock fee (`expectedVersion` + `note` required); audited                                                                                                                                                    |
| POST   | `/payments/unlock/:listingId`                                         | signed in               | start unlock payment (`mock` checkout or SSLCommerz); free if fee is 0                                                                                                                                              |
| GET    | `/payments/unlocks`, `/payments/my`                                   | signed in               | user's unlocked properties (with decrypted contact/map) and payment history                                                                                                                                         |
| POST   | `/payments/sslcommerz/success`, `/fail`, `/cancel`, `/ipn`            | gateway                 | SSLCommerz callbacks with server-side validation                                                                                                                                                                    |
| GET    | `/visits/my`                                                          | signed in               | renter's visit requests                                                                                                                                                                                             |
| POST   | `/visits/listing/:listingId`, `/visits/:id/cancel`                    | signed in               | request a free visit (contact info blocked in notes) or cancel                                                                                                                                                      |
| GET    | `/owner/visits`                                                       | owner / agent           | incoming visit requests (optional `?status=` filter; no renter phone)                                                                                                                                               |
| POST   | `/owner/visits/:id/respond`                                           | owner / agent           | approve, decline (reason required), or mark completed; audited                                                                                                                                                      |
| GET    | `/owner/notifications`                                                | owner / agent           | due post-unlock availability check-ins (2 h + 1 day reminder, no SMS)                                                                                                                                               |
| POST   | `/owner/notifications/:id/answer`, `/dismiss`                         | owner / agent           | update listing availability or dismiss check-in; audited                                                                                                                                                            |
| GET    | `/owner/verifications`                                                | owner / agent           | owner account verification status and submitted requests                                                                                                                                                            |
| POST   | `/owner/verifications`                                                | owner / agent           | submit owner or listing verification request (`identity`, `ownership`, `site_visit`); audited                                                                                                                       |
| GET    | `/complaints/my`                                                      | signed in               | reports and complaints filed by the current user                                                                                                                                                                    |
| POST   | `/complaints`                                                         | signed in               | submit a general complaint (JSON or `multipart/form-data` with optional `attachment`); audited                                                                                                                      |
| POST   | `/complaints/listing/:listingId`                                      | signed in               | report a published listing (blocks own listing and duplicate open reports); audited                                                                                                                                 |
| GET    | `/admin/trust/verifications`, `/admin/trust/complaints`               | admin                   | list verification requests and complaints (`?status=`, `?reason=`, `?reporterRole=` filters)                                                                                                                        |
| POST   | `/admin/trust/verifications/:id/review`                               | admin                   | approve or reject (note required) a verification request; audited                                                                                                                                                   |
| POST   | `/admin/trust/complaints/:id/update`                                  | admin                   | move complaint to `investigating`, `resolved` (optionally hiding listing), or `dismissed`; audited                                                                                                                  |
| GET    | `/bookmarks`                                                          | signed in               | user's saved/bookmarked published listings                                                                                                                                                                          |
| POST   | `/bookmarks/:listingId`, `DELETE /bookmarks/:listingId`               | signed in               | save or unsave a published listing (idempotent)                                                                                                                                                                     |
| GET    | `/owner/analytics`                                                    | owner / agent           | summary KPIs and per-listing views (excluding owner), unlocks, visits, and saves                                                                                                                                    |
| GET    | `/admin/overview`                                                     | admin                   | platform KPIs (users, listings, revenue, unlocks), moderation queue counts, and recent audit activity with actor names                                                                                              |

## Security in M1

- Passwords: bcrypt (12 rounds). Login errors do not reveal whether a number is registered, and take the same
  time either way. 5 failed logins lock the account for 15 minutes.
- Codes: 6 digits, stored as keyed hashes, valid 5 minutes, single use, 5 tries, 60 s between sends, 5 per hour.
- Sessions: 15-minute access token held in memory by the web app (never in localStorage). 30-day refresh
  token in an httpOnly, SameSite=Strict cookie, rotated on every use; reusing an old one revokes the session.
  Password change or reset, role change and suspension end existing sessions immediately.
- Admins: authenticator-app second factor required; codes cannot be replayed; the secret is encrypted at rest
  (AES-256-GCM).
- Requests: Helmet headers, CORS allowlist, 100 KB body limit, rate limits (300 per 15 min overall, 30 per
  15 min on auth), MongoDB operator injection blocked, unknown fields rejected.
- Audit log: append-only, records sign-ins, failures, lockouts and every admin change; IP addresses are
  stored only as hashes. Logs redact phones, passwords, codes and tokens.

## Layout

```
shared/src/        constants, phone helpers, Zod schemas, catalog & listing rules
server/src/
  config/          env validation, database connection
  lib/             crypto, field encryption, errors, logger, local photo storage
  middleware/      auth guards, validation, errors, rate limits
  modules/         auth, users, admin, audit, catalog, locations, listings, health
  providers/sms/   SMS gateway adapter (console in development)
  scripts/         seed-admin, seed-listings
server/tests/      API tests against an in-memory replica set
client/src/
  auth/            session context, route guards
  components/      ui (shadcn/ui), layout, dynamic forms, listing cards/location/map pickers
  pages/           auth, catalog, listings, dashboards, owner, admin
  lib/             api wrapper, catalog & listing helpers
docs/decisions.md  decisions taken while building, for review
```

## Next modules

M9 verification, complaints, dashboards and admin tools. Set `PAYMENT_PROVIDER=sslcommerz` and
`SSLCOMMERZ_*` in `server/.env` before production.
