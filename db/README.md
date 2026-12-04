# Database

- `migrations/` — one migration per table group (see table lists in each `models/*.model.js` header).
  Run: `npx knex migrate:latest`
- `seeds/` — sample data + a default admin account. Run: `npx knex seed:run`
- `ERD.md` — the full target schema (diagrams + notes on every table). Write migrations to match it.
- `schema.sql` — the production structure as one SQL script (44 tables, keys, constraints, indexes,
  plus the 3 `pillars` rows; no other data). It is the migrations applied to an empty database and
  exported with `pg_dump --schema-only --no-owner --no-privileges`. Needs PostgreSQL 15+.
  Recreate: `createdb srca && psql -v ON_ERROR_STOP=1 -d srca -f db/schema.sql`
- `erd.pdf` / `erd.png` — one-page diagram of that same schema, drawn by `scripts/export-erd.js`.
  To regenerate both after a new migration, build a scratch database from the migrations (never
  production): `createdb srca_schema && DB_NAME=srca_schema npx knex migrate:latest`, then
  `pg_dump --schema-only --no-owner --no-privileges --exclude-table='knex_migrations*' srca_schema`
  for the SQL, and `DB_NAME=srca_schema node db/scripts/export-erd.js > erd.dot && dot -Tpdf erd.dot -o db/erd.pdf`
  for the diagram (Graphviz).
- **Production database:** it already exists. It's Amazon RDS for PostgreSQL 17 in Sydney, connected in PR #10, and it holds live data. **Never create a new one.** To check or change its AWS settings, paste the [AWS database brief](ERD.md#aws-database-brief-paste-into-claude) into a Claude session that has AWS access. Change the tables only by adding a migration: it runs on the next deploy, and migrations that already ran are never edited.

Roles stored in `users.role`: `staff`, `admin` (admin also acts as editor/publisher). Only staff and admins can log in, and MFA (authenticator app) is required. The public, including university teams, never has an account.
