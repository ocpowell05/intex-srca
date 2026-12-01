/**
 * FILE: middleware/spamGuard.js — Spam protection for public forms
 *
 * PURPOSE: Reject bot submissions (hidden honeypot field, minimum time-to-submit check,
 *          optional CAPTCHA) before they reach the CRM.
 * USED BY: routes/involved.routes.js (Page 4 inquiry form + university applications)
 * SUPPORTS: Page 5 Lite CRM — keeps spam out of contact/inquiry records
 */
