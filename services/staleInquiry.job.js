/**
 * FILE: services/staleInquiry.job.js
 *
 * PURPOSE: Scheduled job (started from index.js). Flags inquiries with no staff response after 5 BUSINESS days (skip weekends; optionally Solomon Islands public holidays) and emails the owner/admins.
 * USED BY: Page 5 (stale flag shown in list + dashboard)
 */
