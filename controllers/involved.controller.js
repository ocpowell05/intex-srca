/**
 * FILE: controllers/involved.controller.js — PAGE 4: Get Involved + University Project Board
 *
 * FUNCTIONS TO BUILD: showPaths, showDonorPath, showUniversityPath, showBusinessPath,
 *                     showInquiryForm, submitInquiry, listProjects, showProject,
 *                     showApplyForm, submitApplication
 *   - submitInquiry:
 *       1. contactMatcher.service → find existing contact by email or create new (Page 5)
 *       2. Save inquiry (status = New), auto-assign owner if rules exist
 *       3. email.service → auto-reply to submitter + notify assigned staff
 *   - submitApplication: save application for rubric scoring in Page 5
 *
 * MODELS: contact, inquiry, university, content
 * SERVICES: contactMatcher, email
 * VIEWS: views/public/involved/*
 */
