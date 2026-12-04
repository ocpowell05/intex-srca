# SRCA website, Lite CRM and field app

The Solomon Rise & Care Association (SRCA) is a non-profit in the Solomon Islands working across three pillars: education, health and economic development. This project gives SRCA one system for:

- a **public website** that shows donors and partners where the money goes, using only approved field data and consented photos;
- a **Lite CRM** where staff answer inquiries and keep track of contacts and donations;
- an **offline field app** that staff use on their phones in villages with no signal. Reports sync and go through review before anything reaches the public site.

**Live site:** https://srca.2-02.is404.net  ·  Staff sign in at [/login](https://srca.2-02.is404.net/login)

Built with Node.js, Express 5, EJS and PostgreSQL (Knex), and hosted on AWS Elastic Beanstalk with Amazon RDS.

---

## What's in it

### Public pages (no login)

| Page | URL | What it does |
|---|---|---|
| Page 2: Home | `/` | Mission, impact numbers (from approved reports only, each with its as-of date), project map (Leaflet + OpenStreetMap) with pillar filters, success stories |
| Stories | `/stories/:slug` | One success story. Shown only while everyone in it has valid consent on file |
| About | `/about` | Who SRCA is, the team |
| Page 3: Transparency | `/transparency` | SRCA business profiles with live employee and self-sustaining figures, plus annual reports and other PDF documents to download |
| Page 4: Get Involved | `/get-involved` | Current needs and one inquiry form (donor, volunteer, partner, university and more) that goes straight into the CRM |
| Privacy | `/privacy` | Privacy policy |

The text and photos on these pages are edited by staff in Site content (Page 6). Nothing goes live until it is published.

### Staff workspace (login + authenticator app)

| Page | URL | Who | What it does |
|---|---|---|---|
| Page 1: Login + MFA | `/login` | all staff | Password, then a 6-digit authenticator code. Setup is required on first sign-in; 10 one-time recovery codes |
| Page 5: Inquiries & contacts | `/admin/crm` | all staff | Inquiry board, contact records, notes, donations, people at an organization, reply by email. Inquiries without a reply after 5 business days are flagged. Admins can export to CSV and delete |
| Projects | `/admin/projects` | all staff view, editors edit | Projects on the map, their field reports and photos |
| Page 6: Site content | `/admin/content` | editors | Edit every public page, business profile, story and document as drafts, preview, publish, restore an older version |
| Page 7: Photos & consent | `/admin/consent` | all staff view, editors record | Consent for each person in a photo (scope, guardian, signed form), withdrawal, full audit history |
| Donor updates | `/admin/updates` | all staff view, editors draft | Donor update drafts built from approved figures and stories. Every number links to its source report |
| Page 8: Field app | `/field` | editors | Works offline on a phone (service worker + IndexedDB): visits, people served, business figures, stories, GPS, photos. Syncs when back online |
| Page 9: Review queue | `/staff/review` | all staff view, admins approve | Approve or reject reports, fix mistakes (history kept), resolve sync conflicts side by side |
| Page 10: Results | `/staff/results` | all staff | Headline results recalculated from approved reports, with a drill-down to the reports behind each number |
| Team access | `/admin/team` | admins | Add staff, change roles, deactivate, reset a password or MFA |
| Getting started | `/staff/guide` | all staff | Guide and a guided tour of the CRM |

**Roles:** `viewer` can read everything, `editor` can also create and edit (and record in the field app), and `admin` can also approve reports, delete, export and manage the team. The public never logs in.

**AI assist (optional):** when an Anthropic API key is set, Claude sorts new inquiries, drafts replies and drafts donor updates. Staff check every result before it changes a record or reaches anyone. Without a key, everything still works and drafts start from templates.

### How data flows

```
Field app (Page 8) ──sync──▶ Review queue (Page 9) ──approve──▶ Results (Page 10) ──▶ Home / Transparency
Get Involved form (Page 4) ──▶ CRM (Page 5)
Site content (Page 6) ──publish──▶ public pages      Photos & consent (Page 7) ──gates──▶ every public photo and story
```

### Security and privacy

- **Login:** bcrypt passwords and TOTP multi-factor authentication. MFA secrets are encrypted at rest (AES-256-GCM, `services/secretBox.service.js`). An unknown email and a wrong password get the same message and take the same time to answer.
- **Sessions** are stored in Postgres. Cookies are `httpOnly`, `secure` and `sameSite=lax`. The session ID changes at sign-in, and visitors who don't sign in get no cookie.
- **Rate limits** on login, MFA and the public inquiry form, plus a honeypot and timing spam check. AWS WAF sits in front of the site as well.
- **Cross-site POSTs are rejected** (`middleware/sameOrigin.js`). Helmet sets a strict Content-Security-Policy and other headers. Staff pages are never cached.
- **The database** is reached only over verified TLS. The app's database account can read and write rows but cannot change tables; migrations run under a separate account.
- **Photo consent rule:** a photo of people appears publicly only when everyone in it has valid consent with website scope (guardian consent for children). If consent is withdrawn, the photo is hidden on the next page load.
- **Uploads** are checked by their actual bytes, not their file name. Photos have GPS and other metadata removed and are resized before they are stored (S3 in production).

### AWS architecture

| Piece | Service |
|---|---|
| App servers | Elastic Beanstalk `srca-prod` (Node.js, Sydney `ap-southeast-2`). Runs 1–2 servers across Availability Zones, behind a load balancer with HTTPS |
| Database | Amazon RDS for PostgreSQL 17, private subnet, TLS required |
| Files | Amazon S3 (photos and documents) |
| Secrets | AWS Secrets Manager (database login, session secret, MFA key), loaded into the environment at boot |
| Protection | AWS WAF (IP reputation, rate limit, common attack rules), HTTP → HTTPS redirect |
| Deploys | GitHub Actions with OIDC (no stored AWS keys). New servers start first, and a failed deploy never replaces the live site |
| Logs | CloudWatch Logs (app and nginx, 7 days) |

---

## For developers

### Run it locally

1. Install Node.js 20 or newer and PostgreSQL (for example `brew install postgresql@16 && brew services start postgresql@16`).
2. Create the database: `createdb intex_srca`
3. `cp .env.example .env` and fill it in. Locally you need the `DB_*` values, `MFA_ENCRYPTION_KEY` (64 hex characters; `.env.example` shows how to generate one) and the `ADMIN_*` values for your first account. Email (`SMTP_*`) and AI (`ANTHROPIC_API_KEY`) are optional.
4. Install and set up:
   ```sh
   npm install
   npm run migrate   # create the tables
   npm run seed      # first admin from ADMIN_* + local demo data
   npm run dev       # http://localhost:3000, restarts when files change
   ```

The public pages render without a database. Forms, sessions and staff pages need it.

**Demo logins (local only):** `demo-admin@srca.test`, `demo-editor@srca.test`, `demo-viewer@srca.test`, password `DEMO_PASSWORD` from `.env` or `srca-demo-2026`. These and the demo CRM data only seed against a database on `localhost`, never in production. Each account sets up an authenticator app the first time it signs in.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start with auto-restart |
| `npm start` | Start |
| `npm run migrate` | Apply new migrations |
| `npm run migrate:rollback` | Undo the last batch of migrations (local only) |
| `npm run seed` | Run every seed (admin, demo data, site content) |
| `npx knex seed:run --specific=02_demo_crm.js` | Run one seed |

There is no test suite or build step. Check a change by running the app and using the page.

### How deploys work

Every push to `main` deploys automatically (`.github/workflows/deploy.yml`). Before the new version goes live, the server runs the migrations, creates the first admin (only if one is configured and doesn't exist yet) and adds the first version of any new editable page (`.ebextensions/01-migrate.config`). If any of these steps fails, the deploy fails and the previous version keeps running. To redeploy by hand: Actions → "Deploy to Elastic Beanstalk" → **Run workflow**.

- **Change the database:** add a new file in `db/migrations/`. Never edit a migration that has already run in production, and keep each migration compatible with the code that is still live during the deploy.
- **Production database:** already set up and live. Don't create another one. Production staff accounts are created at `/admin/team`, never with seeds or SQL.

### Where things are

| Folder | What's in it |
|---|---|
| `routes/` | URL → controller, plus which middleware (login, roles, rate limits) applies |
| `controllers/` | Reads the request, validates, calls models and services, renders a view or redirects |
| `models/` | The only code that queries the database (each function takes `trx = db` last) |
| `services/` | Shared logic: content versioning, consent rule, results, field sync, image cleaning, email, AI, encryption |
| `middleware/` | Auth and roles, rate limits, spam guard, same-origin check, uploads, flash messages |
| `config/` | Database, session, staff menu, editable page sections, option lists (`constants.js`) |
| `views/` | EJS pages: `public/`, `admin/`, `staff/`, `errors/`, and shared `partials/` |
| `public/` | CSS, browser JS (including the field app in `public/js/field/`), images |
| `db/` | Migrations, seeds, the TLS certificate bundle, and the [ERD](db/ERD.md) (the target schema) |

Every file starts with a header comment (`FILE`, `PURPOSE`, `USED BY`) that explains what it does and which pages it connects to.

### Adding a page

1. Read [docs/CONVENTIONS.md](docs/CONVENTIONS.md) (request flow, forms, roles, errors, views). `controllers/involved.controller.js` is the reference example.
2. Add a route file, controller and views. For a staff sidebar page, add one item to `config/staffMenu.js`, which mounts the route and adds the menu link. Public routes are mounted in `index.js`.
3. Option lists (pillars, contact types, roles…) live in `config/constants.js`. A new value also needs a migration that updates the matching database CHECK constraint.
4. A new outside script, font or image host must be added to the Content-Security-Policy in `index.js`, or the browser will block it.
