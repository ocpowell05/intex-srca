# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Website, Lite CRM and offline field app for the Solomon Rise & Care Association (SRCA). Node.js 20+, Express 5, EJS, PostgreSQL via Knex (CommonJS). Hosted on AWS Elastic Beanstalk (`srca-prod`, `ap-southeast-2`) with Amazon RDS for PostgreSQL 17.

## Commands

```sh
npm run dev               # node --watch index.js → http://localhost:3000
npm start                 # node index.js
npm run migrate           # knex migrate:latest
npm run migrate:rollback
npm run seed              # 01_admin_user (from ADMIN_* in .env) + 02_demo_crm (local-only demo accounts and CRM data)
npx knex seed:run --specific=02_demo_crm.js
```

There is no test suite, linter or build step (`npm test` is a placeholder). Verify changes by running the app.

Local setup: `createdb intex_srca`, copy `.env.example` to `.env`, fill in `DB_*`, `MFA_ENCRYPTION_KEY` (64 hex chars) and `ADMIN_*`. Public pages render without a database; sessions, forms and staff pages need it. Demo logins (`demo-admin|editor|viewer@srca.test`, password `DEMO_PASSWORD` or `srca-demo-2026`) only seed against a localhost database, never in production. Every account must enroll an authenticator app (MFA) on first sign-in.

## Deploys and the database

- Every push to `main` deploys automatically (`.github/workflows/deploy.yml`, GitHub OIDC → Beanstalk). On the server, `.ebextensions/01-migrate.config` runs `knex migrate:latest --env production` and the admin seed before the new version goes live; a failed migration fails the deploy.
- The production RDS database already exists and holds live data. Never create a new one. Change schema only by **adding** a migration in `db/migrations/`; never edit one that has already run. Don't add accounts with SQL or seeds on production (admins use `/admin/team`).
- Production connects to RDS over verified TLS using `db/certs/rds-global-bundle.pem` (see `knexfile.js`). `DB_SSL=true` enables TLS locally.
- `db/ERD.md` is the target schema; column names in code must match it exactly. It also contains the AWS database brief for infrastructure changes.

## Architecture

`docs/CONVENTIONS.md` is the authoritative coding standard (request flow, model signatures, forms, roles, errors, views, page-to-page data contracts). Read it before building a page. `controllers/involved.controller.js` is the reference implementation.

- **Layers:** `routes/` (URLs + middleware only) → `controllers/` (validate, call models/services, render or redirect) → `models/` (the only code that calls Knex; each function takes `trx = db` as its last argument so controllers can wrap multi-table writes in `db.transaction`).
- **Pages are numbered** (Page 1 login … Page 10 results). The ROUTE MOUNT MAP comment at the top of `index.js` maps each URL prefix to its router. Pages 1–10 are built and mounted. Staff sidebar pages are mounted from `config/staffMenu.js` (add a page there, not in `index.js`); other routers go above the 404 handler in `index.js`. A few files are still **placeholders with only a header comment** describing planned work (`models/organization.model.js`, `pillar.model.js`, `university.model.js`; the university project board and full-page map are not built). Check a file's header before assuming it works.
- **Site content (Page 6):** editable public text is defined in `config/contentSections.js` (fixed sections and fields per page, length limits, and the original text as defaults). Pages read it with `versioning.getPublishedPage(key)`, which falls back to the defaults without a database; views print it with `<%= %>`. Every save inserts a `content_versions` row, publish points `content_items.published_version_id` at the latest version, restore copies an old version into a new draft, and "Discard changes" points the item back at its live version, marking the dropped drafts `discarded_at`/`discarded_by` (never deleting them). `db/seeds/08_site_content.js` runs on every deploy to create version 1 of any new page. Staff previews render the real public view through the page's render function (e.g. `home.controller.js renderHome`) with `preview` set. Fixed photo places on Home and About are `image` fields: an upload is cleaned and cropped to the place's fixed shape (`services/image.service.js`, sharp), stored under `site/` and saved as a `photos` row, so it follows the consent rule. Publishing is refused until it passes, and `services/pagePhotos.service.js` shows the original photo (`public/images`) whenever it stops passing. Public URL `/site-photos/:id` serves only photos on a published version. Every other upload (project reports, field app) is also cleaned (metadata/GPS stripped, at most 2000 px) before it is stored. Transparency documents (`/admin/content/documents`, `controllers/cmsDocument.controller.js`, `config/documentProfile.js`) are PDFs (`middleware/upload.js documentUpload`, up to 25 MB, checked by their bytes) with the same versioning as business profiles; each version names its own PDF, and the public download `/transparency/documents/:id` serves published rows only. Business profiles (`/admin/content/businesses`, `controllers/cmsBusiness.controller.js`, fields in `config/businessProfile.js`) use the same versioning, but publishing copies the version into the live `businesses` row (the ERD's hybrid model); employee and progress figures still come only from `headline_results`, built from approved `business_metrics` field reports, which staff can also enter on the business's edit page (admins choose "Publish now" or the Review queue; editors always go to review). Admins delete a business with no field reports, or archive one that has them (`active = false` hides it from the public site and the field app). `/transparency` lists the 8 most recently added published businesses, 3 at first, then "Load more" (`public/js/load-more.js`). Stories (`/admin/content/stories`, `controllers/cmsStory.controller.js`, `config/storyProfile.js`) work the same way, and publishing a story shown on the site is refused unless its consent and photos pass the consent rule; the public story queries re-check consent on every request, so a withdrawal hides a story immediately and a restored version can't bring it back.
- **File header comments** (`FILE: … PURPOSE: … USED BY:`) describe each file's role and its links to other pages; keep them accurate when changing a file.
- **Option lists** (`PILLARS`, `CONTACT_TYPES`, `CONTACT_STATUSES`, `INTERESTS`, `ROLES`, …) live in `config/constants.js`. Migrations build DB CHECK constraints from them, so adding a value requires both editing the list and a new migration updating the CHECK. Never hard-code these values in views.
- **Auth:** staff-only accounts with three roles (`admin`, `editor`, `viewer`); the public never logs in. Password + TOTP MFA (secrets encrypted with `services/secretBox.service.js`; changing `MFA_ENCRYPTION_KEY` breaks enrolled users). `req.session.user` is set only after both steps pass. Protect routes with `ANY_STAFF` / `CAN_EDIT` / `ADMIN` from `middleware/auth.js`; views get `user` and `can.edit` / `can.admin` from `attachUser` for hiding buttons. Accounts with `mustChangePassword` are forced to `/account/password` by `requireLogin`/`requireRole`.
- **Sessions** are stored in Postgres (`user_sessions`, connect-pg-simple), `saveUninitialized: false` so public visitors get no cookie.
- **Security:** `middleware/sameOrigin.js` rejects cross-site POSTs (no CSRF tokens needed). Helmet CSP in `index.js` lists every external origin (unpkg/Leaflet, Google Fonts, OSM tiles); add new outside sources there or the browser blocks them. Public forms need a rate limiter plus `spamGuard` and its honeypot/`form_started` fields. Staff paths (`/admin`, `/staff`, `/field`, `/account`) are sent `Cache-Control: no-store`.
- **Forms:** `readValues(req.body, FIELDS)` → errors object → re-render with status 422, or save and `res.redirect(303, …)`. Staff pages use `req.flash`; public pages use a query flag (e.g. `?submitted=1`).
- **Errors:** Express 5 forwards rejected async handlers to the error handler in `index.js`; don't wrap handlers in try/catch unless the page can recover.
- **Background job:** `services/staleInquiry.job.js` (node-cron) flags inquiries with no staff response after `STALE_AFTER_BUSINESS_DAYS`, counted in `Pacific/Guadalcanal` time.
- **Views:** `views/public/`, `views/admin/`, `views/staff/`, `views/errors/`, shared `views/partials/`. Reuse partials (`formField`, `flash`, `icon`, `statCard`, …) and classes in `public/css/styles.css`. Escape with `<%= %>`; use `<%- %>` only for `include`.
