# API reference

Base URL: `/api/v1` (in development the web app at http://localhost:5173 proxies it to http://localhost:4000).
This list is generated from the route files; the last column links to the code that handles each endpoint.

- Errors always look like `{ "error": { "code": "...", "message": "...", "details": [] } }`. Codes are listed in
  [`shared/src/constants.js`](../shared/src/constants.js).
- Request bodies are checked with the Zod schemas in [`shared/src`](../shared/src); unknown fields are rejected.
- Signed-in requests send `Authorization: Bearer <access token>`. The refresh token lives in an httpOnly cookie.
- A Postman collection is in [`postman/`](../postman).

## Sign-in and account

Anyone for sign-up, sign-in and password reset; signed in for the rest. Email codes are 6 digits, valid 10 minutes. Phone-code routes answer 503 `SMS_UNAVAILABLE` while SMS is switched off.

| Method | Path                     | Code                                                           |
| ------ | ------------------------ | -------------------------------------------------------------- |
| POST   | `/auth/2fa/enable`       | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/2fa/setup`        | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/2fa/verify`       | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/email/resend`     | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/login`            | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/logout`           | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| GET    | `/auth/me`               | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/otp/request`      | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/password/change`  | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/password/forgot`  | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/password/reset`   | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/refresh`          | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/register`         | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/verify-email`     | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| POST   | `/auth/verify-phone`     | [auth.routes.js](../server/src/modules/auth/auth.routes.js)    |
| GET    | `/users/me`              | [users.routes.js](../server/src/modules/users/users.routes.js) |
| PATCH  | `/users/me`              | [users.routes.js](../server/src/modules/users/users.routes.js) |
| DELETE | `/users/me/avatar`       | [users.routes.js](../server/src/modules/users/users.routes.js) |
| POST   | `/users/me/avatar`       | [users.routes.js](../server/src/modules/users/users.routes.js) |
| POST   | `/users/me/become-owner` | [users.routes.js](../server/src/modules/users/users.routes.js) |
| PATCH  | `/users/me/contact`      | [users.routes.js](../server/src/modules/users/users.routes.js) |
| POST   | `/users/me/phone`        | [users.routes.js](../server/src/modules/users/users.routes.js) |
| POST   | `/users/me/phone/verify` | [users.routes.js](../server/src/modules/users/users.routes.js) |

## Browsing (public)

No sign-in needed. Never returns contact numbers, exact address or map location.

| Method | Path                 | Code                                                                     |
| ------ | -------------------- | ------------------------------------------------------------------------ |
| GET    | `/catalog`           | [catalog.routes.js](../server/src/modules/catalog/catalog.routes.js)     |
| GET    | `/catalog/:key/form` | [catalog.routes.js](../server/src/modules/catalog/catalog.routes.js)     |
| GET    | `/health`            | [health.routes.js](../server/src/modules/health/health.routes.js)        |
| GET    | `/listings`          | [listing.routes.js](../server/src/modules/listings/listing.routes.js)    |
| GET    | `/listings/:id`      | [listing.routes.js](../server/src/modules/listings/listing.routes.js)    |
| GET    | `/locations`         | [location.routes.js](../server/src/modules/locations/location.routes.js) |
| GET    | `/pricing`           | [pricing.routes.js](../server/src/modules/pricing/pricing.routes.js)     |

## Seekers (signed in)

Unlocks, packs, visits, bookmarks, reviews, complaints and notifications. Packs and unlocks are for seeker accounts only (403 `SEEKER_ONLY` for owners and admins).

| Method | Path                                | Code                                                                                 |
| ------ | ----------------------------------- | ------------------------------------------------------------------------------------ |
| GET    | `/bookmarks`                        | [bookmark.routes.js](../server/src/modules/bookmarks/bookmark.routes.js)             |
| DELETE | `/bookmarks/:listingId`             | [bookmark.routes.js](../server/src/modules/bookmarks/bookmark.routes.js)             |
| POST   | `/bookmarks/:listingId`             | [bookmark.routes.js](../server/src/modules/bookmarks/bookmark.routes.js)             |
| POST   | `/complaints`                       | [trust.routes.js](../server/src/modules/trust/trust.routes.js)                       |
| GET    | `/complaints/:id/attachment`        | [trust.routes.js](../server/src/modules/trust/trust.routes.js)                       |
| POST   | `/complaints/listing/:listingId`    | [trust.routes.js](../server/src/modules/trust/trust.routes.js)                       |
| GET    | `/complaints/my`                    | [trust.routes.js](../server/src/modules/trust/trust.routes.js)                       |
| GET    | `/listings/:id/nameplate`           | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                |
| POST   | `/listings/:id/unlock`              | [subscription.routes.js](../server/src/modules/subscriptions/subscription.routes.js) |
| GET    | `/listings/:listingId/reviews`      | [review.routes.js](../server/src/modules/reviews/review.routes.js)                   |
| POST   | `/listings/:listingId/reviews`      | [review.routes.js](../server/src/modules/reviews/review.routes.js)                   |
| DELETE | `/listings/:listingId/reviews/mine` | [review.routes.js](../server/src/modules/reviews/review.routes.js)                   |
| GET    | `/notifications`                    | [inbox.routes.js](../server/src/modules/notifications/inbox.routes.js)               |
| PATCH  | `/notifications/:id/read`           | [inbox.routes.js](../server/src/modules/notifications/inbox.routes.js)               |
| PATCH  | `/notifications/read-all`           | [inbox.routes.js](../server/src/modules/notifications/inbox.routes.js)               |
| GET    | `/notifications/unread-count`       | [inbox.routes.js](../server/src/modules/notifications/inbox.routes.js)               |
| GET    | `/payments/mock/:tranId`            | [payment.routes.js](../server/src/modules/payments/payment.routes.js)                |
| POST   | `/payments/mock/:tranId/complete`   | [payment.routes.js](../server/src/modules/payments/payment.routes.js)                |
| GET    | `/payments/my`                      | [payment.routes.js](../server/src/modules/payments/payment.routes.js)                |
| POST   | `/payments/sslcommerz/success       | fail                                                                                 | cancel` | [payment.routes.js](../server/src/modules/payments/payment.routes.js) |
| POST   | `/payments/sslcommerz/ipn`          | [payment.routes.js](../server/src/modules/payments/payment.routes.js)                |
| POST   | `/payments/unlock/:listingId`       | [payment.routes.js](../server/src/modules/payments/payment.routes.js)                |
| GET    | `/payments/unlocks`                 | [payment.routes.js](../server/src/modules/payments/payment.routes.js)                |
| PATCH  | `/subscriptions/auto-renew`         | [subscription.routes.js](../server/src/modules/subscriptions/subscription.routes.js) |
| GET    | `/subscriptions/me`                 | [subscription.routes.js](../server/src/modules/subscriptions/subscription.routes.js) |
| GET    | `/subscriptions/plans`              | [subscription.routes.js](../server/src/modules/subscriptions/subscription.routes.js) |
| POST   | `/subscriptions/subscribe`          | [subscription.routes.js](../server/src/modules/subscriptions/subscription.routes.js) |
| GET    | `/user/dashboard`                   | [categoryPack.routes.js](../server/src/modules/categoryPacks/categoryPack.routes.js) |
| GET    | `/user/subscriptions/plans`         | [categoryPack.routes.js](../server/src/modules/categoryPacks/categoryPack.routes.js) |
| POST   | `/user/subscriptions/subscribe`     | [categoryPack.routes.js](../server/src/modules/categoryPacks/categoryPack.routes.js) |
| POST   | `/visits/:id/cancel`                | [visit.routes.js](../server/src/modules/visits/visit.routes.js)                      |
| POST   | `/visits/listing/:listingId`        | [visit.routes.js](../server/src/modules/visits/visit.routes.js)                      |
| GET    | `/visits/my`                        | [visit.routes.js](../server/src/modules/visits/visit.routes.js)                      |

## Owners and agents

Requires an owner or agent account.

| Method | Path                                  | Code                                                                                          |
| ------ | ------------------------------------- | --------------------------------------------------------------------------------------------- |
| GET    | `/owner/analytics`                    | [analytics.routes.js](../server/src/modules/analytics/analytics.routes.js)                    |
| GET    | `/owner/listings`                     | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| POST   | `/owner/listings`                     | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| DELETE | `/owner/listings/:id`                 | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| GET    | `/owner/listings/:id`                 | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| PATCH  | `/owner/listings/:id`                 | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| POST   | `/owner/listings/:id/archive`         | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| PATCH  | `/owner/listings/:id/availability`    | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| POST   | `/owner/listings/:id/feature`         | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| DELETE | `/owner/listings/:id/nameplate`       | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| PUT    | `/owner/listings/:id/nameplate`       | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| POST   | `/owner/listings/:id/photos`          | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| DELETE | `/owner/listings/:id/photos/:photoId` | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| PUT    | `/owner/listings/:id/photos/order`    | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| PUT    | `/owner/listings/:id/private`         | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| POST   | `/owner/listings/:id/restore`         | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| POST   | `/owner/listings/:id/submit`          | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| GET    | `/owner/listings/eligibility`         | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| GET    | `/owner/notifications`                | [notification.routes.js](../server/src/modules/notifications/notification.routes.js)          |
| POST   | `/owner/notifications/:id/answer`     | [notification.routes.js](../server/src/modules/notifications/notification.routes.js)          |
| POST   | `/owner/notifications/:id/dismiss`    | [notification.routes.js](../server/src/modules/notifications/notification.routes.js)          |
| POST   | `/owner/subscription/cancel`          | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| POST   | `/owner/subscription/downgrade`       | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| GET    | `/owner/subscription/me`              | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| GET    | `/owner/subscription/plans`           | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| POST   | `/owner/subscription/subscribe`       | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| GET    | `/owner/verification`                 | [ownerVerification.routes.js](../server/src/modules/verification/ownerVerification.routes.js) |
| POST   | `/owner/verification/identity`        | [ownerVerification.routes.js](../server/src/modules/verification/ownerVerification.routes.js) |
| POST   | `/owner/verification/ownership`       | [ownerVerification.routes.js](../server/src/modules/verification/ownerVerification.routes.js) |
| GET    | `/owner/verifications`                | [trust.routes.js](../server/src/modules/trust/trust.routes.js)                                |
| POST   | `/owner/verifications`                | [trust.routes.js](../server/src/modules/trust/trust.routes.js)                                |
| GET    | `/owner/visits`                       | [visit.routes.js](../server/src/modules/visits/visit.routes.js)                               |
| POST   | `/owner/visits/:id/respond`           | [visit.routes.js](../server/src/modules/visits/visit.routes.js)                               |

## Admin

Requires the admin role and two-factor sign-in. Every change is written to the audit log.

| Method | Path                                                  | Code                                                                                          |
| ------ | ----------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| GET    | `/admin/audit-logs`                                   | [admin.routes.js](../server/src/modules/admin/admin.routes.js)                                |
| GET    | `/admin/catalog`                                      | [catalog.routes.js](../server/src/modules/catalog/catalog.routes.js)                          |
| PATCH  | `/admin/catalog/categories/:key`                      | [catalog.routes.js](../server/src/modules/catalog/catalog.routes.js)                          |
| GET    | `/admin/catalog/subcategories/:key`                   | [catalog.routes.js](../server/src/modules/catalog/catalog.routes.js)                          |
| PATCH  | `/admin/catalog/subcategories/:key`                   | [catalog.routes.js](../server/src/modules/catalog/catalog.routes.js)                          |
| PUT    | `/admin/catalog/subcategories/:key/form`              | [catalog.routes.js](../server/src/modules/catalog/catalog.routes.js)                          |
| GET    | `/admin/catalog/subcategories/:key/versions`          | [catalog.routes.js](../server/src/modules/catalog/catalog.routes.js)                          |
| GET    | `/admin/catalog/subcategories/:key/versions/:version` | [catalog.routes.js](../server/src/modules/catalog/catalog.routes.js)                          |
| GET    | `/admin/category-packs`                               | [categoryPack.routes.js](../server/src/modules/categoryPacks/categoryPack.routes.js)          |
| PATCH  | `/admin/category-packs/:slug`                         | [categoryPack.routes.js](../server/src/modules/categoryPacks/categoryPack.routes.js)          |
| GET    | `/admin/complaints`                                   | [complaintReview.routes.js](../server/src/modules/trust/complaintReview.routes.js)            |
| GET    | `/admin/complaints/:id`                               | [complaintReview.routes.js](../server/src/modules/trust/complaintReview.routes.js)            |
| PATCH  | `/admin/complaints/:id`                               | [complaintReview.routes.js](../server/src/modules/trust/complaintReview.routes.js)            |
| GET    | `/admin/complaints/:id/attachment`                    | [complaintReview.routes.js](../server/src/modules/trust/complaintReview.routes.js)            |
| POST   | `/admin/credit-refund`                                | [subscription.routes.js](../server/src/modules/subscriptions/subscription.routes.js)          |
| GET    | `/admin/listings`                                     | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| GET    | `/admin/listings/:id`                                 | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| POST   | `/admin/listings/:id/approve`                         | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| PATCH  | `/admin/listings/:id/availability`                    | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| POST   | `/admin/listings/:id/reject`                          | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| GET    | `/admin/locations`                                    | [location.routes.js](../server/src/modules/locations/location.routes.js)                      |
| POST   | `/admin/locations`                                    | [location.routes.js](../server/src/modules/locations/location.routes.js)                      |
| PATCH  | `/admin/locations/:key`                               | [location.routes.js](../server/src/modules/locations/location.routes.js)                      |
| GET    | `/admin/overview`                                     | [admin.routes.js](../server/src/modules/admin/admin.routes.js)                                |
| GET    | `/admin/owner-subscriptions`                          | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| POST   | `/admin/owner-subscriptions/:id/cancel`               | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| GET    | `/admin/owner-subscriptions/overview`                 | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| GET    | `/admin/owner-subscriptions/plans`                    | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| PATCH  | `/admin/owner-subscriptions/plans/:slug`              | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| GET    | `/admin/owner-subscriptions/transactions`             | [ownerPlan.routes.js](../server/src/modules/ownerPlans/ownerPlan.routes.js)                   |
| GET    | `/admin/owners`                                       | [listing.routes.js](../server/src/modules/listings/listing.routes.js)                         |
| GET    | `/admin/pricing`                                      | [pricing.routes.js](../server/src/modules/pricing/pricing.routes.js)                          |
| PATCH  | `/admin/pricing/:key`                                 | [pricing.routes.js](../server/src/modules/pricing/pricing.routes.js)                          |
| GET    | `/admin/pricing/:key/history`                         | [pricing.routes.js](../server/src/modules/pricing/pricing.routes.js)                          |
| GET    | `/admin/revenue/chart`                                | [revenue.routes.js](../server/src/modules/revenue/revenue.routes.js)                          |
| GET    | `/admin/revenue/export`                               | [revenue.routes.js](../server/src/modules/revenue/revenue.routes.js)                          |
| GET    | `/admin/revenue/summary`                              | [revenue.routes.js](../server/src/modules/revenue/revenue.routes.js)                          |
| GET    | `/admin/revenue/transactions`                         | [revenue.routes.js](../server/src/modules/revenue/revenue.routes.js)                          |
| GET    | `/admin/subscriptions/plans`                          | [subscription.routes.js](../server/src/modules/subscriptions/subscription.routes.js)          |
| PATCH  | `/admin/subscriptions/plans/:slug`                    | [subscription.routes.js](../server/src/modules/subscriptions/subscription.routes.js)          |
| GET    | `/admin/subscriptions/stats`                          | [subscription.routes.js](../server/src/modules/subscriptions/subscription.routes.js)          |
| GET    | `/admin/subscriptions/users/:id/credit`               | [subscription.routes.js](../server/src/modules/subscriptions/subscription.routes.js)          |
| GET    | `/admin/trust/complaints`                             | [trust.routes.js](../server/src/modules/trust/trust.routes.js)                                |
| POST   | `/admin/trust/complaints/:id/update`                  | [trust.routes.js](../server/src/modules/trust/trust.routes.js)                                |
| GET    | `/admin/trust/verifications`                          | [trust.routes.js](../server/src/modules/trust/trust.routes.js)                                |
| POST   | `/admin/trust/verifications/:id/review`               | [trust.routes.js](../server/src/modules/trust/trust.routes.js)                                |
| GET    | `/admin/users`                                        | [admin.routes.js](../server/src/modules/admin/admin.routes.js)                                |
| GET    | `/admin/users/:id`                                    | [admin.routes.js](../server/src/modules/admin/admin.routes.js)                                |
| PATCH  | `/admin/users/:id/roles`                              | [admin.routes.js](../server/src/modules/admin/admin.routes.js)                                |
| PATCH  | `/admin/users/:id/status`                             | [admin.routes.js](../server/src/modules/admin/admin.routes.js)                                |
| GET    | `/admin/verifications`                                | [ownerVerification.routes.js](../server/src/modules/verification/ownerVerification.routes.js) |
| GET    | `/admin/verifications/:id/documents/:kind`            | [ownerVerification.routes.js](../server/src/modules/verification/ownerVerification.routes.js) |
| POST   | `/admin/verifications/:id/review`                     | [ownerVerification.routes.js](../server/src/modules/verification/ownerVerification.routes.js) |

## Site

Served at the site root, not under /api/v1.

| Method | Path           | Code                                                             |
| ------ | -------------- | ---------------------------------------------------------------- |
| GET    | `/sitemap.xml` | [sitemap.routes.js](../server/src/modules/seo/sitemap.routes.js) |
