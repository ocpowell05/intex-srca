# Database

- `migrations/` — one migration per table group (see table lists in each `models/*.model.js` header).
  Run: `npx knex migrate:latest`
- `seeds/` — sample data + a default admin account. Run: `npx knex seed:run`

Roles stored in `users.role`: `user`, `staff`, `admin` (admin also acts as editor/publisher).
