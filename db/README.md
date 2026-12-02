# Database

- `migrations/` — one migration per table group (see table lists in each `models/*.model.js` header).
  Run: `npx knex migrate:latest`
- `seeds/` — sample data + a default admin account. Run: `npx knex seed:run`
- `ERD.md` — the full target schema (diagrams + notes on every table). Write migrations to match it.
- **Setting up the database in AWS:** copy the [AWS build brief](ERD.md#aws-build-brief-paste-into-claude) section of `ERD.md` into a Claude session that has AWS access. It creates Amazon RDS for PostgreSQL; the tables come from the migrations on deploy.

Roles stored in `users.role`: `staff`, `admin` (admin also acts as editor/publisher). Only staff and admins can log in, and MFA (authenticator app) is required. The public, including university teams, never has an account.
