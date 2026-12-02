# Database

- `migrations/` — one migration per table group (see table lists in each `models/*.model.js` header).
  Run: `npx knex migrate:latest`
- `seeds/` — sample data + a default admin account. Run: `npx knex seed:run`
- `ERD.md` — the full target schema (diagrams + notes on every table). Write migrations to match it.

Roles stored in `users.role`: `user`, `staff`, `admin` (admin also acts as editor/publisher).
