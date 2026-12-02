# Database

- `migrations/` — one migration per table group (see table lists in each `models/*.model.js` header).
  Run: `npx knex migrate:latest`
- `seeds/` — sample data + a default admin account. Run: `npx knex seed:run`
- `ERD.md` — the full target schema (diagrams + notes on every table). Write migrations to match it.
- **Production database:** it already exists. It's Amazon RDS for PostgreSQL 17 in Sydney, connected in PR #10, and it holds live data. **Never create a new one.** To check or change its AWS settings, paste the [AWS database brief](ERD.md#aws-database-brief-paste-into-claude) into a Claude session that has AWS access. Change the tables only by adding a migration: it runs on the next deploy, and migrations that already ran are never edited.

Roles stored in `users.role`: `staff`, `admin` (admin also acts as editor/publisher). Only staff and admins can log in, and MFA (authenticator app) is required. The public, including university teams, never has an account.
