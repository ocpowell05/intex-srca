/**
 * FILE: controllers/cms.controller.js — PAGE 6: Site Management
 *
 * FUNCTIONS TO BUILD: list, newDraft, editDraft, saveDraft, submitForReview, preview,
 *                     versions, publish (admin), restore (admin), remove (admin)
 *   - Every save creates a new version (versioning.service.js); nothing goes live until published
 *   - Before publishing, verify every attached photo/story has valid consent (Page 7)
 *   - Editable types: pages, pillars, business profiles, stories, partners, board, documents,
 *                     result descriptions (the numbers themselves come from Page 10)
 *
 * MODELS: content, pillar, business, story, photo, organization, document, consent
 * SERVICES: versioning
 * VIEWS: views/admin/cms/*
 * PUBLISHES TO: Pages 2, 3, 4
 */
