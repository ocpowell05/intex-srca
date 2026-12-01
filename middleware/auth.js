/**
 * FILE: middleware/auth.js — Authentication & role checks
 *
 * PURPOSE:
 *   - requireLogin: redirect to /login (Page 1) if no req.session.user
 *   - requireRole(...roles): 403 unless the session user's role is in the list
 *   - attachUser: expose the session user to all EJS views (res.locals.user) for nav menus
 *
 * ROLES: 'user' | 'staff' | 'admin'  (admin covers the "editor" role)
 *
 * ACCESS RULES USED ACROSS ROUTES:
 *   Pages 1–4         public
 *   /my-applications  user
 *   Page 5 CRM        staff (view, notes, contacts, status, assign) | admin (+ delete, CSV export, rubric config)
 *   Page 6 CMS        staff (create/edit drafts)                    | admin (+ publish, restore versions, delete)
 *   Page 7 Consent    staff (record consent, withdraw items)        | admin (+ delete, override)
 *   Pages 8–10        staff, admin
 *
 * COMMUNICATES WITH: routes/*.routes.js (applied per route), Page 1 (redirect target)
 */
