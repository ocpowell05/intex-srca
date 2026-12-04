/**
 * FILE: routes/crm.routes.js — PAGE 5: Lite CRM
 * ACCESS: viewer (read only) | editor (create + change records) | admin (+ delete, CSV export)
 *
 * ROUTES (any staff role):
 *   GET  /admin/crm                          → board by status (or ?view=table); filter by type, status,
 *                                              pillar, owner (id | me | none), q (search), stale=1
 *   GET  /admin/crm/:id                      → contact detail: inquiries, notes, people, giving, timeline
 *
 * ROUTES (editor + admin):
 *   GET  /admin/crm/new | POST /admin/crm    → add a contact by hand
 *   POST /admin/crm/triage                   → AI triage for every New contact not triaged yet (board button;
 *                                              needs ANTHROPIC_API_KEY)
 *   GET  /admin/crm/:id/edit | POST /admin/crm/:id → edit contact details
 *   POST /admin/crm/:id/status               → New → Contacted → In conversation → Partner/Donor → Closed
 *   POST /admin/crm/:id/owner                → assign owner (emails the assigned staff member)
 *   POST /admin/crm/:id/notes                → add note (optionally "I've replied" → marks inquiries answered)
 *   POST /admin/crm/:id/notes/:noteId/delete → delete note (its author, or an admin)
 *   POST /admin/crm/:id/inquiries/:inquiryId/responded → mark one inquiry as responded
 *   POST /admin/crm/:id/people               → add an additional contact person
 *   POST /admin/crm/:id/people/:personId/delete
 *   POST /admin/crm/:id/donations            → record a gift or pledge
 *   POST /admin/crm/:id/inquiries/:inquiryId/triage/decide  → accept or change each AI suggestion (logged per field)
 *   POST /admin/crm/:id/inquiries/:inquiryId/reply-draft    → draft a first reply (AI, or a template while AI is off)
 *   POST /admin/crm/:id/replies/:draftId/send               → send the edited reply by email; marks the inquiry responded
 *   POST /admin/crm/:id/replies/:draftId/discard
 *
 * ROUTES (admin only):
 *   GET  /admin/crm/export.csv               → CSV export of the current filter
 *   POST /admin/crm/:id/delete               → delete contact (and everything attached to it)
 *   POST /admin/crm/:id/inquiries/:inquiryId/delete
 *   POST /admin/crm/:id/donations/:donationId/delete
 *
 * ROUTES (planned, university board):
 *   GET  /admin/crm/applications, POST /admin/crm/applications/:id/score, …/approve (admin)
 *   POST /admin/crm/milestones/:id/report | review | release-funding (admin), GET/POST /admin/crm/rubric (admin)
 *
 * HANDLER: controllers/crm.controller.js
 * DATA FROM: Page 4 (inquiries + university applications: contacts, inquiries, university_applications)
 * MIDDLEWARE: middleware/auth.js ANY_STAFF on the router; CAN_EDIT / ADMIN per route
 */

const express = require('express');
const crm = require('../controllers/crm.controller');
const { ANY_STAFF, CAN_EDIT, ADMIN } = require('../middleware/auth');

const router = express.Router();

router.use(ANY_STAFF, crm.loadNavCounts);

// Fixed paths before /:id so "new", "export.csv" and "triage" aren't read as ids.
router.get('/', crm.showBoard);
router.get('/export.csv', ADMIN, crm.exportCsv);
router.get('/new', CAN_EDIT, crm.showNewContact);
router.post('/', CAN_EDIT, crm.createContact);
router.post('/triage', CAN_EDIT, crm.triageNew);

router.get('/:id', crm.showContact);
router.get('/:id/edit', CAN_EDIT, crm.showEditContact);
router.post('/:id', CAN_EDIT, crm.updateContact);
router.post('/:id/delete', ADMIN, crm.removeContact);

router.post('/:id/status', CAN_EDIT, crm.changeStatus);
router.post('/:id/owner', CAN_EDIT, crm.assignOwner);

router.post('/:id/notes', CAN_EDIT, crm.addNote);
router.post('/:id/notes/:noteId/delete', CAN_EDIT, crm.removeNote);

router.post('/:id/inquiries/:inquiryId/responded', CAN_EDIT, crm.markResponded);
router.post('/:id/inquiries/:inquiryId/delete', ADMIN, crm.removeInquiry);

router.post('/:id/inquiries/:inquiryId/triage/decide', CAN_EDIT, crm.decideTriage);
router.post('/:id/inquiries/:inquiryId/reply-draft', CAN_EDIT, crm.draftReply);
router.post('/:id/replies/:draftId/send', CAN_EDIT, crm.sendReply);
router.post('/:id/replies/:draftId/discard', CAN_EDIT, crm.discardReply);

router.post('/:id/people', CAN_EDIT, crm.addPerson);
router.post('/:id/people/:personId/delete', CAN_EDIT, crm.removePerson);

router.post('/:id/donations', CAN_EDIT, crm.addDonation);
router.post('/:id/donations/:donationId/delete', ADMIN, crm.removeDonation);

module.exports = router;
