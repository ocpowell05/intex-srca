/**
 * FILE: controllers/crm.controller.js — PAGE 5: Lite CRM
 *
 * FUNCTIONS TO BUILD:
 *   list (filters: type, status, pillar, owner, search, stale-only), dashboard,
 *   showContact, createContact, updateContact, deleteContact (admin),
 *   addNote, addAdditionalContact, assignOwner, changeStatus,
 *   exportCsv (admin), listApplications, scoreApplication, approveApplication (admin),
 *   reviewMilestone, releaseFunding (admin), manageRubric (admin)
 *
 * EXTRA FEATURES (client-friendly ideas):
 *   - Activity timeline per contact (status changes, notes, emails sent)
 *   - "My contacts" view + stale-inquiry badge count in admin nav
 *   - Duplicate-merge tool for contacts matched by email
 *   - Donation/pledge amount + last-contacted date on donor records
 *
 * MODELS: contact, inquiry, university, user, pillar
 * SERVICES: email (owner assignment notice), csvExport, staleInquiry (flags)
 * VIEWS: views/admin/crm/*
 * DATA FROM: Page 4 (contacts + inquiries written by controllers/involved.controller.js; see docs/CONVENTIONS.md)
 *            Progress reports arrive by email and staff enter them here (teams don't log in)
 */
