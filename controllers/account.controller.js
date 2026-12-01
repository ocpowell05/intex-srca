/**
 * FILE: controllers/account.controller.js — PAGE 4 (extension): University team account area
 *
 * FUNCTIONS TO BUILD: listMyApplications, showMyApplication, submitProgressReport
 *   - Show only applications owned by req.session.user
 *   - Progress report per milestone → appears in Page 5 for staff review; admin releases funding
 *
 * MODELS: university, user
 * SERVICES: email (notify assigned staff when a report is submitted)
 * VIEWS: views/public/account/*
 */
