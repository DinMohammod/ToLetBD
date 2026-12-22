# Contributing to ToLetBD

Thanks for helping. This guide covers setting up, how we work with branches and pull requests, and the rules that
keep the platform safe. Start with the [README](README.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 1. Set up

1. Install Node.js 22 LTS.
2. Clone the repository and run `npm install` at the top (it installs `client`, `server` and `shared`).
3. `cp server/.env.example server/.env` and fill it in. Use **your own** MongoDB (a free Atlas cluster or a local
   replica set). Never use, ask for or share the production database or its password.
4. `npm run dev`, then open http://localhost:5173.

Sign-up codes appear in the server log while `RESEND_API_KEY` is empty. `npm run seed:admin` creates an admin from
the `SEED_ADMIN_*` settings; `npm run seed:listings` adds demo data to a local database.

## 2. Branches

- `main` is always working and deployable. Nobody pushes to it directly.
- Make a branch per change, from the latest `main`:
  - `feat/<short-name>` for new features (`feat/owner-chat`)
  - `fix/<short-name>` for bug fixes (`fix/search-pagination`)
  - `docs/<short-name>`, `chore/<short-name>` for the rest
- Keep a branch to one topic. Small pull requests are reviewed faster.

```bash
git switch main
git pull
git switch -c feat/my-change
# work, then
git add <files>
git commit -m "feat(listings): add a floor filter to search"
git push -u origin feat/my-change
```

## 3. Commit messages

`type(area): what changed`, in plain words. Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`.
Examples: `fix(auth): show the cooldown after a resend`, `feat(admin): export complaints as CSV`.
Add a body when the reason is not obvious.

## 4. Before you open a pull request

Run these at the top of the repository; the same checks run on GitHub for every pull request:

```bash
npm run format        # fixes formatting
npm run lint
npm test
npm run build
npm run i18n:check    # when you changed interface text
```

Then open a pull request into `main`, fill in the template, and ask a teammate to review. Merge only when the
checks are green and someone has approved.

## 5. Rules that must not break

- **Never commit secrets:** `server/.env`, API keys, database URLs, passwords, real personal data. If you commit one
  by mistake, tell the team at once so the secret can be changed.
- **Private data:** owner phone numbers, exact addresses, map locations, NID photos and complaint attachments must
  never appear in a public API response, a log line, a notification or a page meant for someone else.
- **Payments:** only the server decides that a payment succeeded.
- **Validation:** request rules go in a Zod schema in `shared/src` and are used on both sides.
- **Audit:** admin actions and views of private data call `audit(...)`.
- **Translations:** every new piece of interface text is written as `msg('English text')` and gets a Bangla line in
  `client/src/i18n/locales/bn.phrases.json`. Keep the wording simple and natural.
- **Tests:** a new endpoint or a changed rule comes with a test in `server/tests`.
- **Decisions:** when you change how something works (not just fix a bug), add a row to `docs/decisions.md`.

## 6. Adding a feature (server)

1. Create `server/src/modules/<feature>/` with `*.model.js`, `*.service.js` and `*.routes.js`.
2. Put request schemas in `shared/src` and export them from `shared/src/index.js`.
3. Mount the router in `server/src/app.js` (or under `/admin` in `modules/admin/admin.routes.js`).
4. Add tests in `server/tests/<feature>.test.js`.
5. The API list in `docs/API.md` is generated from the route files: ask a maintainer to refresh it, or add your
   endpoints to it by hand in the same format.

## 7. Questions

Open a GitHub issue or ask in the team chat. When something in the code surprises you, check `docs/decisions.md`
first: the reason is often written there.
