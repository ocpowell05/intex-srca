/**
 * FILE: middleware/upload.js — Photo / document upload handling
 *
 * PURPOSE: Accept image + PDF uploads, validate type/size, save to uploads/.
 *          Supports chunked/resumable uploads from the offline field app.
 * USED BY:
 *   - routes/cms.routes.js       (Page 6: page photos, business photos, annual reports)
 *   - routes/consent.routes.js   (Page 7: signed consent forms)
 *   - routes/api/sync.routes.js  (Page 8: background photo uploads from the field)
 *   - routes/crm.routes.js       (Page 5: progress report attachments staff save from a team's email)
 */
