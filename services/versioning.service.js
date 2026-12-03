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
 *   - Discarding puts the item back to its live version without publishing anything. The dropped drafts
 *     are kept and marked discarded (who + when); they can still be previewed and restored from History.
 *   Role checks (admin/editor only) are on the routes (routes/cms.routes.js).
 *
 * content_items.status: 'published' when the latest version is the live one, otherwise 'draft'.
 *
 * USED BY: controllers/cms.controller.js, public controllers (getPublishedPage)
 */

const db = require('../config/db');
const Content = require('../models/content.model');
const fmt = require('./formatters');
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

/**
 * The content item of a record (business, story), creating it if the record existed before it was versioned:
 * version 1 is the live record as it is (initialBody), published if the record is on the site (listed).
 */
async function ensureRecordItem(entityType, entityId, { initialBody, listed }) {
  const existing = await Content.findByEntity(entityType, entityId);
  if (existing) return existing;
  try {
    return await db.transaction(async (trx) => {
      const item = await Content.createItem({ entity_type: entityType, entity_id: entityId, status: listed ? 'published' : 'draft' }, trx);
      const version = await Content.createVersion({ content_item_id: item.id, body: initialBody, author_id: null }, trx);
      if (listed) await Content.markVersionPublished(version.id, null, trx);
      return Content.updateItem(item.id, { current_version_id: version.id, published_version_id: listed ? version.id : null }, trx);
    });
  } catch (err) {
    if (err.code === '23505') return Content.findByEntity(entityType, entityId); // created by a request at the same moment
    throw err;
  }
}

/** A new record's content item with the person's first draft as version 1 (inside the caller's transaction). */
async function createRecordItem(trx, { entityType, entityId, body, userId }) {
  const item = await Content.createItem({ entity_type: entityType, entity_id: entityId, status: 'draft', created_by: userId }, trx);
  const version = await Content.createVersion({ content_item_id: item.id, body, author_id: userId }, trx);
  return Content.updateItem(item.id, { current_version_id: version.id }, trx);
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
 * onPublish may refuse by returning { status: 'blocked', reasons: [...] } before writing anything
 * (stories without usable consent); then nothing is published.
 * Returns { status: 'published', version } | { status: 'already' } | { status: 'stale' } | { status: 'blocked', reasons }
 *   stale: a newer version was saved after the person loaded this one; nothing was published.
 */
async function publish({ itemId, versionId, userId, onPublish = null }) {
  return db.transaction(async (trx) => {
    const item = await Content.lockById(itemId, trx);
    if (Number(versionId) !== item.current_version_id) return { status: 'stale' };
    if (item.published_version_id === item.current_version_id) return { status: 'already' };

    const version = await Content.getVersion(itemId, item.current_version_id, trx);
    if (onPublish) {
      const refused = await onPublish(trx, version.body);
      if (refused?.status === 'blocked') return refused;
    }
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

/**
 * Drops the unpublished drafts: the latest version becomes the live one again. Nothing is deleted.
 * currentVersionId is the latest version the person was looking at, so nobody discards a draft they
 * haven't seen (someone may have saved a newer one since).
 * Returns { status: 'discarded', numbers, live } | { status: 'nothing' } | { status: 'stale' } | { status: 'no_live' }
 *   numbers: the version numbers just marked discarded; live: the live version (+ publisher_name)
 */
async function discardDraft({ itemId, currentVersionId, userId }) {
  return db.transaction(async (trx) => {
    const item = await Content.lockById(itemId, trx);
    if (Number(currentVersionId) !== item.current_version_id) return { status: 'stale' };
    if (item.current_version_id === item.published_version_id) return { status: 'nothing' };
    if (!item.published_version_id) return { status: 'no_live' }; // never published: nothing to go back to
    const live = await Content.getVersion(itemId, item.published_version_id, trx);
    const numbers = await Content.markDiscardedAfter(itemId, live.version_number, userId, trx);
    await Content.updateItem(itemId, { current_version_id: live.id, status: 'published' }, trx);
    return { status: 'discarded', numbers, live };
  });
}

/**
 * The flash message after discardDraft, the same for every editor. Says plainly which version is live
 * (with its publish date) and which version numbers were dropped, since numbers keep climbing even when
 * nothing new was published.
 */
function discardMessage(result) {
  if (result.status === 'stale') {
    return { type: 'error', text: 'Nothing was discarded: someone saved a newer version after you opened this page. Check it, then discard again if you still want to.' };
  }
  if (result.status === 'no_live') {
    return { type: 'error', text: 'Nothing was discarded: this has never been published, so there’s no live version to go back to.' };
  }
  if (result.status === 'nothing') return { type: 'success', text: 'There were no unpublished changes to discard.' };
  const { numbers, live } = result;
  const range = numbers.length === 1 ? `Version ${numbers[0]} was`
    : (numbers[numbers.length - 1] - numbers[0] + 1 === numbers.length
      ? `Versions ${numbers[0]}–${numbers[numbers.length - 1]} were`
      : `Versions ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]} were`);
  const when = live.published_at ? ` (published ${fmt.calendarDate(live.published_at)}${live.publisher_name ? ` by ${live.publisher_name}` : ''})` : '';
  return {
    type: 'success',
    text: `Changes discarded. The editor shows version ${live.version_number} again, the version on the public site${when}. ${range} never published; ${numbers.length === 1 ? 'it’s' : 'they’re'} kept in History, marked Discarded.`,
  };
}

module.exports = { getPublishedPage, ensurePageItem, ensureRecordItem, createRecordItem, saveDraft, publish, restore, discardDraft, discardMessage };
