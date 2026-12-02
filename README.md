# SRCA website

Website, Lite CRM and offline field app for the Solomon Rise & Care Association (SRCA). Built with Node.js, Express 5, EJS and PostgreSQL (Knex), and hosted on AWS Elastic Beanstalk with Amazon RDS.

- **Public pages** (no login): Home, Transparency, Get Involved (inquiry form and university project board).
- **Staff workspace** (staff and admin accounts only, password + authenticator-app MFA): CRM, site content, consent, field app, review queue, results.

## Run it locally

1. Install Node.js 20 or newer and PostgreSQL (for example `brew install postgresql@16 && brew services start postgresql@16`).
2. Create the database: `createdb intex_srca`
3. `cp .env.example .env` and fill it in. For local work you need `DB_*`, `MFA_ENCRYPTION_KEY`, and the `ADMIN_*` values for the first account.
4. Install and set up:
   ```sh
   npm install
   npm run migrate   # create the tables
   npm run seed      # create the first admin account from ADMIN_* in .env
   npm run dev       # http://localhost:3000, restarts when files change
   ```

The public pages render without a database. The inquiry form, sessions and anything staff-only need it.

## How deploys work

Every push to `main` deploys automatically (`.github/workflows/deploy.yml`): GitHub Actions zips the commit and sends it to the Elastic Beanstalk environment `srca-prod` in `ap-southeast-2`. On the server, `npm install` runs, then `knex migrate:latest` (`.ebextensions/01-migrate.config`), and the new version goes live only if that succeeds. Database credentials and app secrets come from AWS Secrets Manager, never from the repo.

- **Change the database:** add a new file in `db/migrations/`. Never edit a migration that has already run in production.
- **Production database:** Amazon RDS for PostgreSQL 17 in Sydney, already set up and live. Don't create another one. To check or change its AWS settings, use the [AWS database brief](db/ERD.md#aws-database-brief-paste-into-claude).

## Where things are

| Folder | What's in it |
|---|---|
| `routes/` | URL → controller, plus which middleware (login, roles, rate limits) applies |
| `controllers/` | Reads the request, validates, calls models, renders a view |
| `models/` | The only code that queries the database |
| `services/` | Shared logic (contact matching, form helpers, email, encryption) |
| `middleware/` | Auth and roles, rate limits, spam guard, same-origin check, flash messages, cookie consent |
| `views/` | EJS pages: `public/`, `admin/`, `staff/`, `errors/`, and shared `partials/` |
| `public/` | CSS, browser JS, images |
| `db/` | Migrations, seeds, and the [ERD](db/ERD.md) (the target schema) |
| `config/` | Database, session, and shared option lists (`constants.js`) |

Coding standards and how pages hand data to each other: [docs/CONVENTIONS.md](docs/CONVENTIONS.md).
