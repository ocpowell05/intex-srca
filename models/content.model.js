/**
 * FILE: models/content.model.js
 *
 * TABLES: content_items (entity_type, entity_id, slug, status: draft|published, current_version_id,
 *         published_version_id, created_by), content_versions (content_item_id, version_number,
 *         body jsonb, author_id, created_at, published_at, published_by, restored_from_version_id,
 *         discarded_at, discarded_by)
 * PURPOSE: CMS storage with full version history. Versions are only ever inserted; the only updates to
 *          a version are stamping published_at/published_by the first time it goes live, and
 *          discarded_at/discarded_by when "Discard changes" drops it.
 * USED BY: services/versioning.service.js (the workflow), Page 6 (controllers/cms.controller.js)
 *
 * All queries use the shared Knex instance from config/db.js.
 */

const db = require('../config/db');

const ITEMS = 'content_items';
const VERSIONS = 'content_versions';

function findPageBySlug(slug, trx = db) {
  return trx(ITEMS).where({ entity_type: 'page', slug }).first();
}

// The content item of a record, e.g. findByEntity('business', 3).
function findByEntity(entityType, entityId, trx = db) {
  return trx(ITEMS).where({ entity_type: entityType, entity_id: entityId }).first();
}

// Row lock for the rest of the transaction, so two saves or publishes of one item can't interleave.
function lockById(id, trx) {
  return trx(ITEMS).where({ id }).forUpdate().first();
}

async function createItem(data, trx = db) {
  const [row] = await trx(ITEMS).insert(data).returning('*');
  return row;
}

async function updateItem(id, data, trx = db) {
  const [row] = await trx(ITEMS).where({ id }).update({ ...data, updated_at: trx.fn.now() }).returning('*');
  return row;
}

// Next version_number is computed here, so call it inside a transaction that holds lockById.
async function createVersion({ content_item_id, body, author_id, restored_from_version_id = null }, trx) {
  const { max } = await trx(VERSIONS).where({ content_item_id }).max('version_number as max').first();
  const [row] = await trx(VERSIONS).insert({
    content_item_id,
    version_number: (max || 0) + 1,
    body: JSON.stringify(body),
    author_id,
    restored_from_version_id,
  }).returning('*');
  return row;
}

// A version only if it belongs to this item (ids in URLs are never trusted on their own).
function getVersion(itemId, versionId, trx = db) {
  return trx(`${VERSIONS} as v`)
    .leftJoin('users as a', 'a.id', 'v.author_id')
    .leftJoin('users as p', 'p.id', 'v.published_by')
    .where({ 'v.content_item_id': itemId, 'v.id': versionId })
    .first('v.*', 'a.name as author_name', 'p.name as publisher_name');
}

// Stamps the first publish only; republishing a version keeps its original stamp.
function markVersionPublished(versionId, userId, trx = db) {
  return trx(VERSIONS).where({ id: versionId }).whereNull('published_at')
    .update({ published_at: trx.fn.now(), published_by: userId });
}

// Marks every version newer than afterNumber that isn't discarded yet (the unpublished drafts).
// Returns the version numbers it marked, ascending.
async function markDiscardedAfter(itemId, afterNumber, userId, trx) {
  const rows = await trx(VERSIONS)
    .where({ content_item_id: itemId }).where('version_number', '>', afterNumber).whereNull('discarded_at')
    .update({ discarded_at: trx.fn.now(), discarded_by: userId })
    .returning('version_number');
  return rows.map((r) => r.version_number).sort((a, b) => a - b);
}

// Newest first, with who saved/published/discarded each one and which version it was restored from.
function listVersions(itemId, trx = db) {
  return trx(`${VERSIONS} as v`)
    .leftJoin('users as a', 'a.id', 'v.author_id')
    .leftJoin('users as p', 'p.id', 'v.published_by')
    .leftJoin('users as d', 'd.id', 'v.discarded_by')
    .leftJoin(`${VERSIONS} as r`, 'r.id', 'v.restored_from_version_id')
    .where('v.content_item_id', itemId)
    .orderBy('v.version_number', 'desc')
    .select('v.*', 'a.name as author_name', 'p.name as publisher_name', 'd.name as discarder_name', 'r.version_number as restored_from_number');
}

// The live body of a page, or undefined if it has never been published.
async function getPublishedPageBody(slug, trx = db) {
  const row = await trx(`${ITEMS} as i`)
    .join(`${VERSIONS} as v`, 'v.id', 'i.published_version_id')
    .where({ 'i.entity_type': 'page', 'i.slug': slug })
    .first('v.body');
  return row?.body;
}

// Every page item with its latest and live version numbers and who last saved, for the content list.
function listPages(trx = db) {
  return trx(`${ITEMS} as i`)
    .leftJoin(`${VERSIONS} as c`, 'c.id', 'i.current_version_id')
    .leftJoin(`${VERSIONS} as p`, 'p.id', 'i.published_version_id')
    .leftJoin('users as a', 'a.id', 'c.author_id')
    .where('i.entity_type', 'page')
    .select(
      'i.id', 'i.slug', 'i.status', 'i.current_version_id', 'i.published_version_id',
      'c.version_number as current_number', 'c.created_at as current_saved_at', 'a.name as current_author_name',
      'p.version_number as published_number', 'p.published_at',
    );
}

// The most recent saves across every page, business profile, story and document, newest first, for the "Recent
// changes" table on the content list. Each row carries entity_type, the page slug or the record (entity_id,
// business_name / story_title / document_title) and the body of the version before it (previous_body, null for version 1) so the
// controller can say what changed.
function listRecentVersions(limit, trx = db) {
  return trx(`${VERSIONS} as v`)
    .join(`${ITEMS} as i`, 'i.id', 'v.content_item_id')
    .leftJoin(`${VERSIONS} as prev`, function joinPrevious() {
      this.on('prev.content_item_id', 'v.content_item_id').andOn('prev.version_number', '=', trx.raw('v.version_number - 1'));
    })
    .leftJoin('users as a', 'a.id', 'v.author_id')
    .leftJoin(`${VERSIONS} as r`, 'r.id', 'v.restored_from_version_id')
    .leftJoin('businesses as b', function joinBusiness() {
      this.on('b.id', 'i.entity_id').andOn('i.entity_type', '=', trx.raw('?', ['business']));
    })
    .leftJoin('stories as st', function joinStory() {
      this.on('st.id', 'i.entity_id').andOn('i.entity_type', '=', trx.raw('?', ['story']));
    })
    .leftJoin('documents as d', function joinDocument() {
      this.on('d.id', 'i.entity_id').andOn('i.entity_type', '=', trx.raw('?', ['document']));
    })
    .whereIn('i.entity_type', ['page', 'business', 'story', 'document'])
    .orderBy([{ column: 'v.created_at', order: 'desc' }, { column: 'v.id', order: 'desc' }])
    .limit(limit)
    .select(
      'v.id', 'v.version_number', 'v.body', 'v.created_at', 'v.published_at', 'i.slug', 'i.entity_type', 'i.entity_id',
      'b.name as business_name', 'st.title as story_title', 'd.title as document_title',
      'i.current_version_id', 'i.published_version_id', 'prev.body as previous_body',
      'a.name as author_name', 'r.version_number as restored_from_number',
    );
}

module.exports = {
  findPageBySlug, findByEntity, lockById, createItem, updateItem, createVersion, getVersion, markVersionPublished, markDiscardedAfter,
  listVersions, getPublishedPageBody, listPages, listRecentVersions,
};
