/**
 * FILE: models/story.model.js
 *
 * TABLES: stories (title, slug, body, pillar_key, project_id, person_name, consent_id, published_at), photos
 * PURPOSE: Success stories. Only shown publicly when published (Page 6) AND their consent is valid (Page 7).
 * USED BY: Page 2 (home "Stories" section and /stories/:slug), Page 6 (edit, not built), Page 7 (consent)
 *
 * Public functions apply both halves of the rule in db/ERD.md "Publicly visible photo or story":
 * the story must be published with a usable consent, and each photo must pass whereUsableOnWebsite.
 * All queries use the shared Knex instance from config/db.js.
 */

const db = require('../config/db');
const { whereUsableOnWebsite, whereStoryUsableOnWebsite } = require('./consent.model');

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

module.exports = { listPublic, getPublicBySlug, getPublicPhoto };
