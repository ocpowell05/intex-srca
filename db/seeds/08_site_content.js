/**
 * Site content (Page 6): version 1 of every editable page, holding the text the site showed before it
 * became editable (the defaults in config/contentSections.js), already published. The site looks the
 * same afterwards, and the version history starts from the original text.
 *
 * Runs on every deploy (.ebextensions/01-migrate.config) and locally with `npm run seed`. Safe to repeat:
 * a page that already has a content item is never touched, so staff edits are never overwritten.
 *
 * Uses only the knex instance it's given (no app models), so the knex CLI can exit cleanly.
 * services/versioning.service.js ensurePageItem does the same for a database that wasn't seeded.
 */

const { pageKeys, defaultBody } = require('../../config/contentSections');

exports.seed = async function seed(knex) {
  for (const slug of pageKeys) {
    await knex.transaction(async (trx) => {
      const exists = await trx('content_items').where({ entity_type: 'page', slug }).first('id');
      if (exists) return;

      const [item] = await trx('content_items')
        .insert({ entity_type: 'page', slug, status: 'published' })
        .returning('*');
      const [version] = await trx('content_versions')
        .insert({ content_item_id: item.id, version_number: 1, body: JSON.stringify(defaultBody(slug)), published_at: trx.fn.now() })
        .returning('*');
      await trx('content_items')
        .where({ id: item.id })
        .update({ current_version_id: version.id, published_version_id: version.id, updated_at: trx.fn.now() });
      console.log(`Site content: created version 1 of the "${slug}" page.`);
    });
  }
};
