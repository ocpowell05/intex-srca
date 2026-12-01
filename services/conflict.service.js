/**
 * FILE: services/conflict.service.js
 *
 * PURPOSE: Detect concurrent edits: if an incoming field entry's base version doesn't match the server's current version, keep BOTH versions in entry_conflicts and mark the entry 'conflict'. Resolve by keeping A, B, or a field-by-field merge; never silently overwrite.
 * USED BY: Page 8 (sync controller), Page 9 (conflict compare + resolve)
 */
