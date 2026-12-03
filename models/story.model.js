/**
 * FILE: models/story.model.js
 *
 * TABLES: stories (title, slug, body, pillar_key, project_id, person_name, consent_id, published_at), photos
 * PURPOSE: Success stories. Only shown publicly when published (Page 6) AND their consent is valid (Page 7).
 * USED BY: Page 2 (home "Stories" section and /stories/:slug), Page 6 (staff edit stories as drafts:
 *          controllers/cmsStory.controller.js), Page 7 (consent)
 *
 * The live row and photos.story_id change only when a story version is published (config/storyProfile.js),
 * except create(), which adds a new story hidden (published_at null) so drafts can point at it.
 *
 * Public functions apply both halves of the rule in db/ERD.md "Publicly visible photo or story":
 * the story must be published with a usable consent, and each photo must pass whereUsableOnWebsite.
 * All queries use the shared Knex instance from config/db.js.
 */

const db = require('../config/db');
const { whereUsableOnWebsite, whereStoryUsableOnWebsite, statusOf } = require('./consent.model');

function publicStories() {
  return whereStoryUsableOnWebsite(db('stories')
    .select('stories.id', 'stories.title', 'stories.slug', 'stories.body', 'stories.pillar_key',
      'stories.person_name', 'stories.published_at', 'p.name as project_name', 'p.province as project_province')
    .leftJoin('projects as p', 'p.id', 'stories.project_id')
    .whereNotNull('stories.published_at'));
}

// Photos of the given stories that the website may show, oldest first (the first one leads).
function publicPhotos(storyIds) {
  return whereUsableOnWebsite(db('photos')
    .select('photos.id', 'photos.story_id', 'photos.file_path', 'photos.mime_type', 'photos.caption', 'photos.alt_text')
    .whereIn('photos.story_id', storyIds)
    .where('photos.upload_status', 'complete')
    .where('photos.mime_type', 'like', 'image/%'))
    .orderByRaw('COALESCE(photos.taken_at, photos.created_at), photos.id');
}

/** Newest published, consented stories, each with its usable photos. */
async function listPublic(limit = 3) {
  const stories = await publicStories().orderBy('stories.published_at', 'desc').limit(limit);
  if (stories.length === 0) return [];
  const photos = await publicPhotos(stories.map((s) => s.id));
  return stories.map((s) => ({ ...s, photos: photos.filter((p) => p.story_id === s.id) }));
}

/** One published, consented story by slug, with its usable photos; null if not public. */
async function getPublicBySlug(slug) {
  const story = await publicStories().where('stories.slug', slug).first();
  if (!story) return null;
  return { ...story, photos: await publicPhotos([story.id]) };
}

/** A photo the public may load: usable itself and attached to a public story. */
function getPublicPhoto(photoId) {
  return publicPhotos(publicStories().clearSelect().select('stories.id'))
    .where('photos.id', photoId).first();
}

// ---------- staff (Page 6) ----------

/** Every story for the staff list: its consent (for the status) and content item version numbers. */
function getAllForStaff(trx = db) {
  return trx('stories as s')
    .leftJoin('consents as c', 'c.id', 's.consent_id')
    .leftJoin('content_items as i', function joinItem() {
      this.on('i.entity_id', 's.id').andOn('i.entity_type', '=', trx.raw('?', ['story']));
    })
    .leftJoin('content_versions as cv', 'cv.id', 'i.current_version_id')
    .leftJoin('users as a', 'a.id', 'cv.author_id')
    .select(
      's.id', 's.title', 's.slug', 's.pillar_key', 's.person_name', 's.consent_id', 's.published_at',
      'c.id as c_id', 'c.subject_name as c_subject_name', 'c.subject_is_minor as c_subject_is_minor',
      'c.relationship as c_relationship', 'c.scope as c_scope', 'c.guardian_name as c_guardian_name',
      'c.guardian_consent_at as c_guardian_consent_at', 'c.withdrawn_at as c_withdrawn_at',
      'i.current_version_id', 'i.published_version_id',
      'cv.version_number as current_number', 'cv.created_at as current_saved_at', 'a.name as current_author_name',
    )
    .orderByRaw('s.published_at DESC NULLS LAST, s.created_at DESC');
}

function getById(id, trx = db) {
  return trx('stories').where({ id }).first();
}

// Row lock for the rest of the transaction (publishing reads then rewrites the story and its photos).
function lockById(id, trx) {
  return trx('stories').where({ id }).forUpdate().first();
}

async function slugExists(slug, trx = db) {
  return Boolean(await trx('stories').where({ slug }).first('id'));
}

async function create(data, trx = db) {
  const [row] = await trx('stories').insert(data).returning('*');
  return row;
}

async function update(id, data, trx = db) {
  const [row] = await trx('stories').where({ id }).update({ ...data, updated_at: trx.fn.now() }).returning('*');
  return row;
}

/** Ids of the photos linked to a story (live), ascending. */
async function getPhotoIds(storyId, trx = db) {
  return (await trx('photos').where({ story_id: storyId }).orderBy('id').select('id')).map((p) => p.id);
}

/** Links exactly these photos to the story: unlinks its others, links these (only if free or already its own). */
async function setPhotos(storyId, photoIds, trx) {
  const unlink = trx('photos').where({ story_id: storyId });
  if (photoIds.length) unlink.whereNotIn('id', photoIds);
  await unlink.update({ story_id: null });
  if (photoIds.length) {
    await trx('photos').whereIn('id', photoIds)
      .where((w) => w.whereNull('story_id').orWhere('story_id', storyId))
      .update({ story_id: storyId });
  }
}

/** Finished image photos staff can choose for a story, with their consent status and the story using each. */
async function listPhotoChoices(trx = db) {
  const rows = await trx('photos as photos')
    .leftJoin('consents as c', 'c.id', 'photos.consent_id')
    .leftJoin('stories as st', 'st.id', 'photos.story_id')
    .where('photos.upload_status', 'complete')
    .where('photos.mime_type', 'like', 'image/%')
    .select('photos.id', 'photos.caption', 'photos.alt_text', 'photos.shows_people', 'photos.consent_id', 'photos.story_id',
      'photos.file_path', 'st.title as story_title',
      'c.subject_is_minor as c_subject_is_minor', 'c.scope as c_scope', 'c.relationship as c_relationship',
      'c.guardian_name as c_guardian_name', 'c.guardian_consent_at as c_guardian_consent_at', 'c.withdrawn_at as c_withdrawn_at')
    .orderByRaw('COALESCE(photos.taken_at, photos.created_at) DESC, photos.id DESC')
    .limit(500);
  return rows.map((p) => ({ ...p, consent_status: statusOf(p) }));
}

module.exports = {
  listPublic, getPublicBySlug, getPublicPhoto,
  getAllForStaff, getById, lockById, slugExists, create, update, getPhotoIds, setPhotos, listPhotoChoices,
};
