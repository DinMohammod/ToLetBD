# Architecture

A map of the code: where things live, how a request travels, and the rules the code relies on.
For the reasons behind decisions, see [decisions.md](decisions.md); for endpoints, [API.md](API.md).

## The three parts

```
ToLet/
├── client/   React web app (what people see)
├── server/   Express API (rules, data, payments, email)
├── shared/   Zod schemas and constants imported by both (one source of truth for validation)
├── docs/     architecture, API reference, decisions
├── scripts/  repository tools (i18n check)
└── postman/  API collection for manual testing
```

`shared` is imported as `@pp/shared` from both the client and the server, so a rule such as "a rent must be a whole
number of taka" is written once and checked the same way in the browser and on the server.

## Server (`server/src`)

```
config/       env.js (every setting, validated at start-up; refuses unsafe production settings), db.js
lib/          errors, logger, crypto (hashing), fieldCrypto (AES-256-GCM for private fields),
              roles (seeker / owner checks), storage (photos, encrypted private documents)
middleware/   auth (requireAuth, requireRole, requireSeeker), validate (Zod), rateLimit, error handler
providers/    mail (Resend / SMTP / console), payment (SSLCommerz / mock), sms (disabled for now)
modules/      one folder per feature (see below)
scripts/      seed-admin, seed-listings, reset-admin-2fa
app.js        builds the Express app and mounts every router
server.js     connects to MongoDB, seeds built-in data, starts the background jobs
```

Each feature folder in `modules/` follows the same pattern:

| File           | Holds                                                         |
| -------------- | ------------------------------------------------------------- |
| `*.model.js`   | Mongoose schema and indexes                                   |
| `*.service.js` | The business rules (no HTTP code here)                        |
| `*.routes.js`  | HTTP routes: validation, guards, then a call into the service |
| `*.job.js`     | Background work on a timer, where needed                      |

| Module          | Responsible for                                                                       |
| --------------- | ------------------------------------------------------------------------------------- |
| `auth`          | sign-up, email codes, sign-in, sessions and refresh tokens, admin two-factor          |
| `verification`  | email verification codes (`verification.service.js`) and owner NID / ownership checks |
| `users`         | profile, avatar, contact numbers                                                      |
| `catalog`       | categories, property types and their versioned listing forms                          |
| `locations`     | divisions, districts, upazilas and areas                                              |
| `listings`      | owner listings, photos, private vault (phones, address, map), review queue, search    |
| `pricing`       | one-time unlock fee per property type (versioned)                                     |
| `payments`      | unlock payments, SSLCommerz callbacks, mock checkout                                  |
| `categoryPacks` | seeker packs (several unlocks for one property type)                                  |
| `subscriptions` | old credit plans (no longer sold), credit unlocks and refunds                         |
| `ownerPlans`    | owner plans (Free … Enterprise) and featured boosts                                   |
| `visits`        | free visit requests between seekers and owners                                        |
| `bookmarks`     | saved listings                                                                        |
| `reviews`       | tenant reviews                                                                        |
| `trust`         | complaints (and admin review), note-based verification requests                       |
| `notifications` | in-app inbox (`inbox.*`) and owners' availability check-ins                           |
| `analytics`     | per-listing views, unlocks, visits and saves for owners                               |
| `revenue`       | admin income analytics and CSV export                                                 |
| `admin`         | admin overview, users and roles, audit log viewer                                     |
| `audit`         | the append-only audit log every sensitive action writes to                            |
| `seo`           | `/sitemap.xml` and share-link previews (meta tags in served HTML)                     |
| `health`        | `/api/v1/health`                                                                      |

### A request, end to end

1. `app.js`: security headers, CORS, rate limit, JSON body (100 KB max).
2. The module's router: `requireAuth` / `requireRole` / `requireSeeker`, then `validate()` with a Zod schema from
   `shared` (unknown fields are rejected).
3. The service applies the rules, reads and writes MongoDB, writes to the audit log when needed.
4. Errors are thrown as `AppError(status, code, message)` and turned into
   `{ "error": { "code", "message", "details" } }` by the error handler.

## Web app (`client/src`)

```
main.jsx      providers: React Query, auth session, language, toasts, router
router.jsx    every page, its access guard and its page title (handle.meta)
auth/         session context (useAuth, useRole), route guards
pages/        one file per screen: public, auth, dashboard (seeker), owner, admin, payments
components/   ui (shadcn/ui primitives), layout (navbar, footer), forms, listings, trust, notifications …
lib/          api.js (fetch wrapper), formatters (money, numbers, dates), meta (SEO tags),
              one helper file per feature (listings, catalog, pricing, ownerPlans …)
i18n/         language switcher logic and translations (see below)
```

Data comes from the API through TanStack Query hooks in `lib/*.js`; pages stay mostly layout.

## Rules the code relies on

- **Private data stays private.** Owner phone numbers, exact address, map pin, NID photos and complaint attachments
  are encrypted at rest and only returned to people allowed to see them (an unlocked seeker, the owner, an admin).
  Public endpoints never include them; tests check this.
- **Payments are confirmed on the server**, never trusted from the browser. Unlocks and plan changes happen in
  MongoDB transactions.
- **Account types are fixed at sign-up.** Seeker and owner are separate; seeker purchases are refused for owner and
  admin accounts, and admins cannot switch an account's type.
- **Sign-up is confirmed by an email code.** Codes are stored only as hashes, with expiry, attempt limits and rate
  limits. SMS is postponed (the provider is `disabled`), not removed.
- **Every admin action and every view of private data is audited.**

## Translations (Bangla / English)

- Write interface text in English inside `msg('...')` (from `@/i18n`). The Bangla lives in
  `client/src/i18n/locales/bn.phrases.json`, keyed by the English text.
- Text that arrives from the server (errors, notification titles) is shown through `translateText()`.
- Names stored in the database with `{ en, bn }` (property types, places, statuses) are shown with `t()` from
  `lib/catalog` or `pickLabel()`.
- `npm run i18n:check` lists anything that has no Bangla yet.

## Background jobs

Started in `server.js`: availability check-ins after an unlock, expiring packs, renewing / ending owner plans,
and old credit-plan subscriptions.

## Tests

`server/tests/*.test.js` call the real API (supertest) against an in-memory MongoDB replica set, one file per area.
`shared/src/*.test.js` cover the shared rules. The client has no automated tests yet; check UI changes in the browser.
