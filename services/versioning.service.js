/**
 * FILE: services/versioning.service.js — Draft → publish workflow for site content (Page 6)
 *
 * Works for any content item: page text (pageKey, config/contentSections.js) and records such as business
 * profiles (normalize + onPublish, config/businessProfile.js). normalize(body) puts a stored body in a
 * fixed shape so two versions can be compared; onPublish(trx, body) copies a record's version into its
 * live table inside the publish transaction.
 *
 * RULES:
 *   - Every save inserts a new version (who + when). Nothing is ever overwritten or deleted.
 *   - The public site shows only the published version. Saving never changes it.
 *   - Publishing makes the LATEST version live, and only if it's the one the person was looking at,
 *     so nobody publishes text they haven't seen.
 *   - Restoring copies an old version into a NEW draft (restored_from_version_id). It never publishes.
 *   - Saves check which version the form started from; if someone else saved since, nothing is saved.
 *   Role checks (admin/editor only) are on the routes (routes/cms.routes.js).
 *
 * content_items.status: 'published' when the latest version is the live one, otherwise 'draft'.
 *
 * USED BY: controllers/cms.controller.js, public controllers (getPublishedPage)
 */

const db = require('../config/db');
const Content = require('../models/content.model');
const { getPage, defaultBody, withDefaults } = require('../config/contentSections');

// What the public page shows. Falls back to the default text if the page was never published or the
// database can't be reached, so public pages keep working without a database.
async function getPublishedPage(pageKey) {
  try {
    return withDefaults(pageKey, await Content.getPublishedPageBody(pageKey));
  } catch (err) {
    console.error(`Site content: could not load the "${pageKey}" page, showing default text:`, err.message || err.code || err);
    return defaultBody(pageKey);
  }
}

// The page's content item, creating it with version 1 (the default text, published) if it doesn't
// exist yet. db/seeds/08_site_content.js does the same on deploy; this covers a database that wasn't seeded.
async function ensurePageItem(pageKey) {
  if (!getPage(pageKey)) throw new Error(`Unknown page "${pageKey}"`);
  const existing = await Content.findPageBySlug(pageKey);
  if (existing) return existing;
  try {
    return await db.transaction(async (trx) => {
      const item = await Content.createItem({ entity_type: 'page', slug: pageKey, status: 'published' }, trx);
      const version = await Content.createVersion({ content_item_id: item.id, body: defaultBody(pageKey), author_id: null }, trx);
      await Content.markVersionPublished(version.id, null, trx);
      return Content.updateItem(item.id, { current_version_id: version.id, published_version_id: version.id }, trx);
    });
  } catch (err) {
    // Two people opened the page at once and the other request created it first (unique slug).
    if (err.code === '23505') return Content.findPageBySlug(pageKey);
    throw err;
  }
}

const sameBody = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Pages normalize through their section definitions; records pass their own normalize.
const normalizerFor = ({ pageKey, normalize }) => normalize || ((body) => withDefaults(pageKey, body));

/**
 * Saves a new draft version.
 * Returns { status: 'saved', version } | { status: 'unchanged' } | { status: 'conflict', current }
 *   conflict: someone saved after baseVersionId was loaded; nothing was saved.
 */
async function saveDraft({ itemId, pageKey, normalize, body, baseVersionId, userId }) {
  const norm = normalizerFor({ pageKey, normalize });
  return db.transaction(async (trx) => {
    const item = await Content.lockById(itemId, trx);
    if (Number(baseVersionId) !== item.current_version_id) {
      return { status: 'conflict', current: await Content.getVersion(itemId, item.current_version_id, trx) };
    }
    const current = await Content.getVersion(itemId, item.current_version_id, trx);
    if (current && sameBody(norm(current.body), norm(body))) return { status: 'unchanged' };

    const version = await Content.createVersion({ content_item_id: itemId, body, author_id: userId }, trx);
    await Content.updateItem(itemId, { current_version_id: version.id, status: 'draft' }, trx);
    return { status: 'saved', version };
  });
}

/**
 * Publishes versionId, which must be the latest version. onPublish(trx, body) (records only) writes the
 * version into the live table in the same transaction, so the live row and the history never disagree.
 * Returns { status: 'published', version } | { status: 'already' } | { status: 'stale' }
 *   stale: a newer version was saved after the person loaded this one; nothing was published.
 */
async function publish({ itemId, versionId, userId, onPublish = null }) {
  return db.transaction(async (trx) => {
    const item = await Content.lockById(itemId, trx);
    if (Number(versionId) !== item.current_version_id) return { status: 'stale' };
    if (item.published_version_id === item.current_version_id) return { status: 'already' };

    const version = await Content.getVersion(itemId, item.current_version_id, trx);
    if (onPublish) await onPublish(trx, version.body);
    await Content.markVersionPublished(item.current_version_id, userId, trx);
    await Content.updateItem(itemId, { published_version_id: item.current_version_id, status: 'published' }, trx);
    return { status: 'published', version };
  });
}

/**
 * Copies an old version into a new draft on top of the history.
 * Returns { status: 'restored', version } | { status: 'unchanged' } | { status: 'not_found' }
 */
async function restore({ itemId, pageKey, normalize, versionId, userId }) {
  const norm = normalizerFor({ pageKey, normalize });
  return db.transaction(async (trx) => {
    const item = await Content.lockById(itemId, trx);
    const old = await Content.getVersion(itemId, versionId, trx);
    if (!old) return { status: 'not_found' };
    const body = norm(old.body);
    const current = await Content.getVersion(itemId, item.current_version_id, trx);
    if (current && sameBody(norm(current.body), body)) return { status: 'unchanged' };

    const version = await Content.createVersion({
      content_item_id: itemId, body, author_id: userId, restored_from_version_id: old.id,
    }, trx);
    await Content.updateItem(itemId, { current_version_id: version.id, status: 'draft' }, trx);
    return { status: 'restored', version, from: old };
  });
}

module.exports = { getPublishedPage, ensurePageItem, saveDraft, publish, restore };
