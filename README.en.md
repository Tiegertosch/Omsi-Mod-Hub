<p align="center">
  <a href="README.md">🇩🇪 Deutsch</a> · <a href="README.en.md">🇬🇧 English</a>
</p>

<p align="center">
  <img src="docs/images/made-with-ai.png" alt="Made with AI – this project was built with AI" width="400">
</p>

# OMSI Mod Hub

International catalogue and download portal for mods for the bus simulator **OMSI 2** (working title).

Players find mods, see requirements, versions and compatibility, and get to the creator's original source. The portal **does not host any mod archives itself** – downloads always point to external sites that are clearly marked as such.

> **Status:** Public beta. The public area, user accounts, creator dashboard and admin area (approvals, hiding, reports, bans, categories/tags, audit log) are implemented. What is still missing is listed under [Known limitations](#known-limitations) and [Next steps](#next-steps).
>
> OMSI is a trademark of its respective owners. OMSI Mod Hub is a community project and not an official offering of the developers or publishers.

The detailed documentation under `docs/` (architecture, deployment, project status) is currently only available in German.

## Features (current state)

| Area | Status |
| --- | --- |
| Home page with categories, new, updated and popular projects, creators | ✅ from the database |
| Mod catalogue `/mods` and categories `/mods/busse`, `/mods/karten`, … | ✅ |
| Server-side search, tag filters (AND), price filter (freeware/payware), sorting, pagination, shareable URLs | ✅ |
| Project detail page with versions, changelog, installation, requirements, licence, contributors | ✅ |
| Requirements & add-ons as a list: name, optional link, freeware ("Download") or payware ("Visit shop") | ✅ |
| Saved projects: save projects (button on the project page, guests are sent to sign in), overview at `/dashboard/favorites` | ✅ |
| Email when a saved project gets a new version: on by default, can be turned off in the settings (account) and via the unsubscribe link in every email (including one-click `List-Unsubscribe`), at most one round per project in 6 hours | ✅ |
| Required projects on the hub: selectable by search in the editor (published only, up to 20), linked under "Requirements" on the project page, and "Required by" in the other direction | ✅ |
| Projects as freeware or payware: payware gets a badge on cards and the project page, download buttons read "Visit shop" | ✅ |
| External download links with labelling, click counting via `/go/[id]` | ✅ |
| Report function (Server Action, rate limit, honeypot, CAPTCHA) | ✅ handled under `/admin/reports` |
| Creator directory and profiles | ✅ |
| German/English: language-specific routes, metadata, fallback for project texts | ✅ |
| SEO: titles, descriptions, canonical, hreflang, Open Graph, sitemap, robots.txt | ✅ |
| Caching of public data (`use cache` with tags), real HTTP 404 for unknown projects, categories, creators and pages | ✅ |
| Two-step registration with progress indicator: account details, then a 6-digit code from the email (one box per digit, resend, correct the address), login (email or username), logout | ✅ Better Auth |
| Forgot / reset password via email link | ✅ |
| Self-hosted CAPTCHA [Cap](https://trycap.dev) (proof of work in the browser, “Verifying …” shown directly in the submit button) for registration, login, “forgot password” and reports; no data sent to third parties | ✅ |
| Dashboard and settings (display name, preferred language, change password) | ✅ |
| Account: change email address (confirmed via old and new address), list and sign out signed-in devices, delete account including all projects | ✅ |
| Two-factor authentication with an authenticator app and backup codes (optional, mandatory for admins) | ✅ |
| Roles `user` / `creator` / `admin`, checked server-side; admin overview (key figures, reports, new accounts) | ✅ |
| Become a creator (creator profile), project list, tabbed editor: DE/EN texts with formatting, category, tags, licence, add-ons, contributors, images, downloads | ✅ |
| Cover image and screenshots: secure upload (signature check, ≤ 5 MB, re-encoded to WebP without metadata); shown together in a carousel on the project page (swipe, arrows, thumbnails), preview cards show only the cover | ✅ |
| Versions with formatted changelog and several external download links | ✅ |
| Status: draft → submit → approval/rejection (with reason), withdraw, archive; preview | ✅ |
| Delete a project (in any status, confirmed with a code sent by email) | ✅ |
| Admin: approval queue and hiding/unhiding published projects (with reason) `/admin/projects` | ✅ |
| Admin: handle reports (open → in progress → resolved/dismissed, internal note) `/admin/reports` | ✅ |
| Admin: search accounts and ban them temporarily/permanently (ends sessions, optionally hides projects, email with reason and duration) `/admin/users` | ✅ |
| Appeals against hidden or rejected projects, account bans and dismissed reports. Six months from the decision. Access by email or private guest status link, reviewed under `/admin/appeals` | ✅ |
| Admin: create, edit, delete categories and tags `/admin/categories`, `/admin/tags`; move projects to another category; audit log with filters by area and action, paginated `/admin/audit` | ✅ |
| Admin: mark download links as broken, block them (with reason, email to the creator) or release them from the project or a report; blocked links disappear publicly, `/go` returns 404, and the block stays even if the creator changes the URL | ✅ |
| Automatic download link checks flag two confirmed 404/410 responses for moderation | ✅ |
| Emails to creators on approval, rejection, hiding, unhiding and after an appeal has been decided | ✅ |
| Emails as styled HTML matching the website (dark header, button for the main link) with a plain-text version | ✅ |
| Mail queue: background sending with retries on SMTP errors, codes before notifications, content deleted after sending, separate health check `/api/health/mail` | ✅ |
| Application monitoring: `/api/health/application` signals an error to an external monitor after five unexpected server errors within ten minutes | ✅ |
| Legal pages: imprint, privacy policy, versioned terms of use with consent to new versions | ✅ |

## Technology

- **Next.js 16.4** (App Router, Cache Components, Turbopack), **React 19.3**, **TypeScript** (strict)
- **Tailwind CSS 4** with custom design tokens, icons from **lucide-react**
- **Prisma 7.10** with **PostgreSQL** (driver adapter `@prisma/adapter-pg`)
- **Better Auth 1.7** (email/password, plugins `username` and `admin`), **nodemailer** for emails
- **next-intl 4** for internationalisation
- **Zod 4** for validation
- **Vitest 5** (unit) and **Playwright 1.64** (end-to-end)
- Package manager **pnpm 12**

Rationale and architecture decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (German).

## Requirements

- Node.js **≥ 20.19** (tested with 24.22)
- pnpm **12** (`npm install -g pnpm`)
- **PostgreSQL** (tested with 18; on Windows via the official installer)

## Installation

Create a role and a database once (asks for the password of the `postgres` user; Prisma needs `CREATEDB` locally for a shadow database when generating migrations):

```bash
psql -U postgres -h localhost \
  -c "CREATE ROLE omsi_mod_hub LOGIN CREATEDB PASSWORD 'YOUR-OWN-PASSWORD';" \
  -c "CREATE DATABASE omsi_mod_hub OWNER omsi_mod_hub;"
```

On Windows, `psql` is located at `C:\Program Files\PostgreSQL\<version>\bin\psql.exe`.

```bash
pnpm install          # installs dependencies and generates the Prisma client
cp .env.example .env  # Windows PowerShell: Copy-Item .env.example .env
                      # → set DATABASE_URL (password) and BETTER_AUTH_SECRET
pnpm db:migrate       # applies the migrations
pnpm db:seed          # categories, tags and clearly marked sample data
pnpm dev              # http://localhost:3000
```

pnpm 12 only runs build scripts of dependencies after approval. The required approvals (`prisma`, `@prisma/engines`, `esbuild`) are already listed in `pnpm-workspace.yaml`; `better-sqlite3` only comes in indirectly via Prisma Studio and is not built.

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection, e.g. `postgresql://omsi_mod_hub:PASSWORD@localhost:5432/omsi_mod_hub`. |
| `NEXT_PUBLIC_SITE_URL` | recommended | Public base URL without a trailing slash; used for canonical URLs, sitemap and Open Graph. Default: `http://localhost:3000`. |
| `BETTER_AUTH_SECRET` | yes | Random secret (≥ 32 characters) for signing sessions and tokens. Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
| `CAP_SECRET` | yes | Separate random secret (≥ 32 characters) for Cap, the self-hosted CAPTCHA. Signs the challenges; generate like `BETTER_AUTH_SECRET`. |
| `BETTER_AUTH_URL` | yes | Public URL of the app. Links in emails point there; it must match the address being used. |
| `MAIL_TRANSPORT` | yes in production | `file` (development: emails as JSON in `./.dev-mail`), `console` (development) or `smtp`. Without a value, `file` applies locally; in production, sending then fails. |
| `SMTP_URL`, `MAIL_FROM` | with `smtp` | e.g. `smtps://user:pass@smtp.example.com:465` and `OMSI Mod Hub <no-reply@example.com>` |
| `MAIL_SEND_INTERVAL_MS` | no | Pause between two SMTP sends in milliseconds (default 2000), spares the mail provider's limits. |
| `MAIL_HOURLY_LIMIT` | recommended with `smtp` | Maximum SMTP send attempts per hour (the mail provider's limit, e.g. `90` for 100/hour). Notifications use at most 80 %, the rest is reserved for codes and account emails; beyond that, emails wait for the next hour. No limit if unset. |
| `PROJECT_REVIEW_REQUIRED` | no | `true` (default): submissions need admin approval. `false`: submitting publishes directly. |
| `UPLOAD_DIR` | no | Storage for uploaded images, default `./storage/uploads` (not in `public/`, served via `/media/…`). |
| `MEDIA_STORAGE` | no | `local` (default) or `s3` for a private S3-compatible bucket. See [DEPLOYMENT.md](docs/DEPLOYMENT.md) for setup and copying existing images. |

Template: [.env.example](.env.example). Real credentials never belong in the repository.

## Accounts and roles

- **Registration** requires a confirmed email address before signing in is possible. After registering, `/confirm-email` opens for the 6-digit code; anyone signing in while unconfirmed lands there too and receives a new code. Locally, the code is in the subject of the newest file in `.dev-mail/`.
- **Roles:** `user` (default), `creator`, `admin`. Roles can be changed neither during registration nor via the API – only server-side.
- **First admin account:** register and confirm an account as usual, then run locally on the server:
  ```bash
  pnpm user:set-role your@address.example admin
  ```
  The change is recorded in the audit log. There is intentionally no web route and no seed for this.
- **Creators:** Every confirmed account can create a creator profile under *Dashboard → My projects* and thereby gets the `creator` role (logged). Projects go through: draft → *Submit for review* (checklist: texts in the original language, category, licence, at least one version with a link) → approval or rejection with a reason under `/admin/projects`. Published projects remain editable; changes are public immediately. The URL slug is fixed after the first publication.
- **Protected areas:** `/dashboard` (signed in) and `/admin` (role `admin`; others get a 404). Checks happen server-side in every page and every Server Action; without a session cookie, the proxy only redirects to the login in advance.

## Database

| Command | Purpose |
| --- | --- |
| `pnpm db:migrate` | Create and apply a migration from schema changes (development) |
| `pnpm db:deploy` | Apply existing migrations (production/CI) |
| `pnpm db:seed` | Create or update categories and tags; regenerate sample data |
| `SEED_SAMPLES=false pnpm db:seed` | Base data only, no sample data |
| `pnpm db:clear-samples` | Remove all sample data (`isSample = true`) |
| `pnpm db:reset` | Reset the database, re-run all migrations and the seed (**deletes all data**) |
| `pnpm db:studio` | Open Prisma Studio |
| `pnpm user:set-role <email> <user\|creator\|admin>` | Set the role of a confirmed account (local CLI, with audit log). Admins then have to set up two-factor authentication in their settings. |
| `pnpm user:disable-2fa <email>` | Emergency: turn off two-factor authentication for an account whose app and backup codes are lost (signs out all devices, with audit log) |
| `pnpm mail:test <email>` | Check the SMTP configuration and send a test email |
| `pnpm cap:assets` | Copy the Cap widget files from `node_modules` to `public/cap` (after updating `cap-widget` or `@cap.js/wasm`) |
| `pnpm data:cleanup` | Apply retention periods: old rate-limit entries, expired sessions, codes and CAPTCHA entries, moderation decisions without an appeal once the deadline has passed and closed appeals after 6 months, accounts unconfirmed after 7 days, closed reports after 6 and audit log entries after 12 months (daily via timer on the server) |

**Sample data:** All creators and projects from the seed are fictional, marked with `isSample = true`, labelled as "Sample data" in the interface, excluded from search engines via `noindex` and only link to `example.com`. The illustrations under `public/samples/` were made specifically for this project. The seed creates **no admin accounts and no passwords**.

**Backups:** `pg_dump --format=custom "postgresql://…"`; on the server, `deploy/backup.sh` takes care of this (see docs/DEPLOYMENT.md).

## Development, tests and build

Run `node scripts/test-local.mjs` for checks and integration tests using a fresh local PostgreSQL instance and seeded data. Add `--e2e` to build the app and run Playwright, with optional Playwright filters after the flag. The runner uses separate uploads and file-based email and stops the temporary database after the run. Set `OMSI_TEST_POSTGRES_BIN` if PostgreSQL's `initdb` and `pg_ctl` are installed outside the default location.

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Development server |
| `pnpm typecheck` | Generate route types and check TypeScript |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm check` | typecheck + lint + test |
| `pnpm build` / `pnpm start` | Production build / server |
| `pnpm test:e2e` | Playwright tests against the production build (run `pnpm build` first, database seeded) |

Install the browser for the E2E tests once: `pnpm exec playwright install chromium`. The tests start their own server on port 3000 (it must match `BETTER_AUTH_URL`; an already running server, e.g. `pnpm dev`, is not reused – the run aborts instead). The test server writes emails to its own folder `.e2e-mail/`; `.dev-mail/` stays untouched. If `pnpm dev` is currently running on port 3000, use a different port: `E2E_PORT=3001 BETTER_AUTH_URL=http://localhost:3001 pnpm test:e2e`. Test accounts (`@e2e.example.com`) together with their projects, reports, audit entries and test emails, as well as test categories/tags (`e2e-…`), are removed automatically afterwards, as are guest reports from tests (text starting with "E2E").

## Operations / deployment

The first beta runs on its own Linux server (Node.js with systemd, Caddy as HTTPS reverse proxy, PostgreSQL on the same server, images on disk). The step-by-step guide is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) (German), the related files under [deploy/](deploy/):

- `deploy.sh`: deployment with release folders, health check and automatic rollback
- `backup.sh`: daily backup of database and images, optionally copied to a Hetzner Storage Box (`BACKUP_REMOTE`)
- `omsi-mod-hub-cleanup.timer`: daily data cleanup according to the retention periods
- systemd units, `Caddyfile.example`, `env.production.example`

`GET /api/health` reports whether the app and the database are reachable; the endpoint is intended for monitoring.

## Project structure

```
messages/              UI texts (de.json, en.json)
prisma/                schema, migrations, seed
public/cap/            Cap widget (copied from node_modules, plus own loader load.js)
public/samples/        own illustrations for sample data
src/
  app/
    [locale]/          localised pages (home, mods, creators, search, legal,
                       login, register, confirm-email, forgot-/reset-password, verify-email, dashboard, admin)
    api/auth/[...all]/ Better Auth endpoints
    api/cap/[scope]/   Cap: issue challenges and redeem solutions for single-use tokens
    go/[linkId]/       redirect to external downloads (counts clicks)
    sitemap.ts, robots.ts, icon.svg
  components/
    layout/            header, footer, navigation, language switch, search
    mods/              project cards, catalogue, detail view, download links, report form
    creators/          creator cards
    auth/, account/    sign-in forms, account menu, settings forms
    editor/, creator/  project editor (data, media, versions, status), creator profile
    admin/             navigation, moderation, reports, bans, category/tag forms
    ui/                base components (button, badge, form fields, empty/loading/notice states)
  i18n/                next-intl: routing, navigation, request configuration
  lib/                 auth.ts (Better Auth configuration) and pure helper functions
  server/
    session.ts         data access layer: current user, requireUser/requireAdmin
    data/              database queries (server-side only)
    actions/           Server Actions (sign-in, account, projects, moderation, reports, accounts, categories/tags)
    admin-action.ts    shared checks for admin actions (role, rate limit)
    emails.ts          localised email texts (verification code, password, email change, moderation decisions)
    mail.ts            sendMailInBackground(): put a mail into the queue
    mail-outbox.ts     queue (sending loop, retries), started from src/instrumentation.ts
    mail-transport.ts  actual delivery (file/console/smtp)
    images.ts, storage.ts  image validation/re-encoding (sharp) and storage
  app/media/[key]/     serving uploaded images
  proxy.ts             language detection, early redirect for protected areas
scripts/               set-role.ts (roles via CLI), send-test-mail.ts (SMTP test), cleanup-e2e.ts
deploy/                server configuration and scripts (see docs/DEPLOYMENT.md)
tests/
  unit/                Vitest
  e2e/                 Playwright
```

## Known limitations

- **Moderation:** Admin rights are managed through the CLI. Admins cannot be banned. Moderators can hide projects when issuing a ban and review those projects individually before restoring them. The ban email gives verified account holders the reason, duration and appeal link. Categories are managed at one level. Category and tag slugs are fixed once created.
- **Notifications** are sent in the background without a queue; if sending fails, this is only logged (no retry). Nothing is sent to sample accounts.
- **Image storage:** Uploads use the file system (`UPLOAD_DIR`) by default. A private S3-compatible bucket is also supported. Backups must cover the active storage backend.
- **Screenshot order** cannot be changed yet (upload order); image descriptions can only be set when uploading.
- **Mail queue:** The sending loop runs inside the server process (one instance; with several instances the reservation prevents duplicate sends). A failure only shows after the next attempt; codes whose validity runs out are no longer sent.
- **SMTP delivery:** The E2E tests use `MAIL_TRANSPORT=file`. `pnpm mail:test <address>` checks the SMTP access (in use with a real SMTP provider on the beta).
- **IP-based rate limits** read `X-Forwarded-For`. This is only reliable behind a reverse proxy that sets or overwrites this header; exposed directly to the internet, the IP limit could be bypassed. Limits per account/email remain effective.
- **Usernames** cannot be changed after registration (part of the profile URL). Admins cannot delete their own account; the role is revoked via CLI first. Deleting an account creates `user.self_delete` audit entries without an actor; the E2E cleanup script (`scripts/cleanup-e2e.ts`) intentionally does not remove them because they cannot be distinguished from real ones.
- **Caching:** Public data is cached (details in ARCHITECTURE.md). After a change, lists and the catalogue still show the old state for one request; click counters can be up to a few minutes old. Changes made directly in the database (seed, Prisma Studio, CLI) only appear after the cache lifetime expires or after a restart. The cache lives in memory – multiple server instances need a shared cache handler. `pnpm build` needs access to the database.
- **404 check in the proxy:** For project, category, creator and legal pages, the proxy queries the database via unique indexes on every request (including prefetches). With very high traffic, a short-lived cache for this would make sense.
- **Search:** Substring search uses a normalised column and a PostgreSQL trigram index (`pg_trgm`). Text queries default to relevance, placing exact titles first, followed by other title matches. Publication date, update and popularity are also available.
- **Link clicks** are counted without bot detection beyond a user-agent heuristic and are therefore an approximation.
- **Language switch:** until the page has loaded in the browser (hydration), the language link leads to the home page of the other language; afterwards to the same page including search parameters. The static page shell does not know the current path.
- **Dark mode only**; a light theme is not planned as long as there is no demand.
- **Legal texts:** The imprint contains the details from the imprint service (online-impressum.de). The privacy policy is based on the WBS Legal generator, extended with the details specific to OMSI Mod Hub (account, cookies, email delivery via checkdomain, retention periods, etc.), and stored as `content/legal/privacy.de.md`, the English version as `privacy.en.md` (new version: replace the files; if a language version is missing, the page shows the German text with a notice). The terms of use are versioned under `content/legal/terms/<version>.de.md` (binding) and `.en.md` (reading version); a new version is registered in `src/lib/legal.ts`, and signed-in users must then accept it via a popup or close their account. The terms have been legally reviewed. Registration from age 16 (confirmed via checkbox).
- **CAPTCHA requires JavaScript:** registration, login, “forgot password” and reports only work with JavaScript (proof of work in the browser); without JavaScript a notice is shown and the server rejects the request. All other forms still work without JavaScript. Submitting takes about one to a few seconds depending on the device. Cap runs without the optional browser instrumentation (detection of automated browsers).
- **Content Security Policy without nonces:** nonces would render every page dynamically and are incompatible with Partial Prerendering. Inline scripts are therefore allowed; scripts, connections, frames, plugins and form targets are restricted to the site's own origin (`next.config.ts`).

## Next steps

1. **Scaling:** Managed database with point-in-time recovery, shared cache handler for multiple instances.

## Contributing

Feedback, bug reports and suggestions are welcome – ideally as an issue. For larger changes, please open an issue first so we can agree on the direction. Before a pull request, run `pnpm check` and `pnpm build && pnpm test:e2e`.

Please do **not** report security vulnerabilities as a public issue; follow [SECURITY.md](SECURITY.md) instead.

## License

Copyright © 2026 SirTiegertosch

This project is licensed under the **GNU Affero General Public License v3.0** ([LICENSE](LICENSE)). Anyone who modifies the code and runs it as a website must make the modified source code available to its users under this licence as well.

Not covered by the licence are the legal texts under `content/legal/` (partly created with a generator) and the imprint details in `messages/*.json`: they relate to the operation of omsi-modhub.de and must not be reused for other sites.
