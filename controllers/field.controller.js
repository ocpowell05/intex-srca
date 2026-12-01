/**
 * FILE: controllers/field.controller.js — PAGE 8: Offline Recording
 *
 * FUNCTIONS TO BUILD: showApp, showNewEntry, showQueue, lookups
 *   - Renders the PWA shell; the form works without a connection
 *   - lookups: projects, businesses, pillars as JSON so the phone can cache them offline
 *   - Actual saving happens client-side (public/js/field/offline-db.js) and is sent via
 *     controllers/sync.controller.js
 *
 * MODELS: pillar, business
 * VIEWS: views/staff/field/*
 */
