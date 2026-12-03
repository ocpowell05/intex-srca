# Conventions

How the code is organized and how pages hand data to each other. Follow these when building a new page so it plugs into the rest of the app without surprises. [controllers/involved.controller.js](../controllers/involved.controller.js) is the working example for most of this.

## 1. Request flow

```
routes/x.routes.js  →  controllers/x.controller.js  →  models/x.model.js  →  database
       (URL, middleware)      (validate, decide, render)      (queries only)
```

- **Routes** list URLs and attach middleware: `requireRole`, rate limits, `spamGuard`, uploads. They hold no logic.
- **Controllers** read and validate input, call models and services, then render a view or redirect. They don't write SQL.
- **Models** are the only files that call Knex. Each one starts with `const db = require('../config/db');`.
- **Transactions:** when one action writes several tables, the controller opens the transaction and passes `trx` to every model call:
  ```js
  await db.transaction(async (trx) => {
    const contact = await findOrCreateContact(details, trx);
    await Inquiry.create({ contact_id: contact.id, ... }, trx);
  });
  ```
- **New routers** are mounted in [index.js](../index.js), with the path from its ROUTE MOUNT MAP comment, above the 404 handler.

## 2. Models

- Each function takes its arguments first and then `trx = db`, so it works inside or outside a transaction.
- Inserts and updates return the row: `const [row] = await trx(TABLE).insert(data).returning('*'); return row;`
- Updates set `updated_at: trx.fn.now()`.
- **Standard names:** `getAll(filters)`, `getById(id)`, `create(data)`, `update(id, data)`, `remove(id)`. Add specific lookups as `findByX`.
- **Emails are lowercased and trimmed inside the model** (`contact.model.js`, `user.model.js`). Callers pass whatever the user typed.
- **Column names are exactly as in [db/ERD.md](../db/ERD.md)** (snake_case, `pillar_key`, not `pillar`). Pass rows to views as they come back. If a value is computed in the controller, use camelCase (for example `startLabel` or `selfSustainingPct`) so it's clear it isn't a column.

## 3. Fixed option lists

Contact type, contact status, interest and pillar all come from [config/constants.js](../config/constants.js) (`CONTACT_TYPES`, `CONTACT_STATUSES`, `INTERESTS`, `PILLARS`). The migrations build the database CHECK constraints from the same lists, so:

- Use them in forms, validation (`isOption(LIST, value)`) and filters. Never hard-code `'in_conversation'` and the like in a view.
- Adding a value means adding it to the list **and** adding a migration that updates the CHECK.

## 4. Forms

Every form works the same way:

1. **Read:** `const values = readValues(req.body, FIELDS)` from [services/formHelpers.js](../services/formHelpers.js). This gives trimmed strings, with `''` when a field is missing.
2. **Validate:** build an `errors` object of `{ field: 'Message to show' }`, using `isEmail`, `isPhone` and `isOption`. Lengths match the ERD column sizes.
3. **Invalid:** re-render the same view with **status 422**, passing back `values` and `errors`. Each field uses the `formField` partial, which shows its own error. Put an error summary at the top that links to each field (copy it from `views/public/involved/index.ejs`).
4. **Valid:** save, then **redirect with 303** (`res.redirect(303, url)`), so a refresh doesn't submit twice.
5. **Success message:**
   - Staff pages use `req.flash('success', 'Contact saved.')` before the redirect, and include `partials/flash` in the view.
   - Public pages don't have a session, so they use a query flag instead (for example `?submitted=1`).

**Public forms** also need `inquiryLimiter` (or a limiter of their own) plus `spamGuard` on the route, and the honeypot and `form_started` fields in the form (see [middleware/spamGuard.js](../middleware/spamGuard.js)). The handler must handle both flags it sets: `req.isSpam` (honeypot filled: fake a success, save nothing) and `req.submittedTooFast` (could be a person using autofill: re-render the form with their values and ask them to send it again, never drop it silently).

**Cross-site protection is automatic:** [middleware/sameOrigin.js](../middleware/sameOrigin.js) rejects any POST that comes from another website. Forms need no token. Just post to a same-site URL.

## 5. Logins and roles

- Only staff accounts exist, in three roles: `admin`, `editor`, `viewer` (`ROLES` in config/constants.js). There is no public sign-up. MFA is required for every account.
  - **viewer**: read-only. **editor**: create and change records, and edit and publish site content. **admin**: everything, plus delete and CSV export.
- **Session shape** (set only after the password *and* the MFA code pass):
  - `req.session.user = { id, name, email, role, mustChangePassword, tutorialDone }`, available in every view as `user`
  - `req.session.mfaPending = { userId, expiresAt }`, set between the password step and the code step
  - `req.session.returnTo`, the page `requireLogin` sent someone away from
- **Protecting routes** ([middleware/auth.js](../middleware/auth.js)):
  ```js
  const { ANY_STAFF, CAN_EDIT, ADMIN } = require('../middleware/auth');
  router.use(ANY_STAFF);                         // the whole staff router
  router.post('/:id/notes', CAN_EDIT, c.addNote); // editors and admins
  router.post('/:id/delete', ADMIN, c.remove);    // admin-only action
  ```
  Also hide buttons in the view with `can.edit` / `can.admin` (set for every view by `attachUser`). The route check is what actually enforces it.
- **Accounts are managed in the browser** at `/admin/team` (admins only): add a person, change roles, reset a password or MFA, deactivate. A new or reset account gets a temporary password that is shown once and never stored in plain text. `requireLogin` / `requireRole` send that person to `/account/password` until they choose their own, so every staff route gets this for free. Don't add accounts with SQL or seeds on production.

## 6. Errors

- Throw, or let an `await` reject: Express 5 sends it to the error handler in `index.js`, which logs it and renders `views/errors/500.ejs`. Don't wrap every handler in `try/catch`.
- Catch an error only when the page can recover, for example re-rendering a form with "We couldn't save that, try again" (see `submitInquiry`).
- **Not found:** `return res.status(404).render('errors/404')` (for example, when `getById` returns nothing).
- **Wrong role:** `requireRole` renders `errors/403` for you.

## 7. Views

Every full page has the same skeleton:

```ejs
<!doctype html>
<html lang="en">
<head>
  <%- include('../../partials/head') %>
</head>
<body>
  <%- include('../../partials/header') %>   <%# staff pages: adminNav + adminTopbar; field app: fieldHeader %>
  <main id="main"> ... </main>
  <%- include('../../partials/footer') %>
</body>
</html>
```

- Pass `title` (`'Page | Solomon Rise & Care Association'`) and `description` from the controller.
- **Staff pages** also pass `activeNav` (`'crm'`, `'content'`, …) and `breadcrumbs` for `adminNav` and `adminTopbar`.
- **Reuse the partials** (`formField`, `flash`, `icon`, `statCard`, `pillarCard`, `projectCard`) and the classes in `public/css/styles.css` rather than writing new markup styles.
- Use `<%= %>` for anything that came from a user or the database. Use `<%- %>` only for `include(...)`.
- **New outside resources** (a script, font or image host) must be added to the Content-Security-Policy in `index.js`, or the browser will block them.

## 8. How the pages connect

| From | To | What's passed |
|---|---|---|
| Page 4 inquiry form | Page 5 CRM | `contacts` (`first_name, last_name, email, phone, organization_name, type, pillar_key, newsletter_opt_in, newsletter_opt_in_at`, `status = 'new'`) and `inquiries` (`contact_id, type, interest, pillar_key, message, submitted_at`). The CRM lists contacts and their inquiries, and sets `first_response_at` / `responded_by` on the first staff action. |
| Page 4 links | Page 4 form | `/get-involved?type=…&interest=…&pillar=…#inquiry` pre-fills the form. Only values from `constants.js` are accepted. |
| Page 4 application form (planned) | Page 5 applications | `university_applications` linked to a contact (found or created by email, the same as inquiries). Teams don't log in. |
| Page 1 login | Pages 5–10 | `req.session.user`. Redirect after login: `/admin/crm` (or `returnTo`). |
| Pages 5–10 | Public pages | Only published rows (`published_at IS NOT NULL`), and photos and stories only with valid consent (see the rules in db/ERD.md). |

## 9. Names

- **Files:** `thing.routes.js`, `thing.controller.js`, `thing.model.js`, `thing.service.js`. Views go in `views/<area>/<thing>/<action>.ejs`.
- **Controller functions:** `showX` (GET a page), `submitX` / `createX` / `updateX` / `removeX` (POST).
- **URLs:** lowercase with hyphens (`/get-involved`). Staff areas live under `/admin/...`, `/staff/...` and `/field`.
