/**
 * Site content (Page 6): the words around the impact numbers ("Our impact so far") move from their own
 * page ('results', shown to staff as "Impact numbers") into the Home page editor, where the strip appears.
 * config/contentSections.js now defines them as Home sections: 'impact' { heading, note } (was
 * results.strip) and 'metric_<key>' { show, label } (same keys as before).
 *
 * Data only. If staff ever changed the 'results' text (it has a published version after version 1),
 * its live text is copied into a new published version of the Home page, so the site looks the same:
 *   - Home has no unpublished draft: one new version (live Home text + impact text), published.
 *   - Home has an unpublished draft: that version, published, then a new draft (the draft's text +
 *     impact text) on top, so the draft is kept and still waiting to be published.
 * Nothing is deleted: the 'results' content item and its history stay in the database, unused.
 * Safe to run on a fresh database (no pages yet: nothing to do) and idempotent (skips a Home version that
 * already has an 'impact' section).
 *
 * down: nothing to undo. The added versions are ordinary history; the 'results' rows were never changed.
 */

exports.up = async function up(knex) {
  await knex.transaction(async (trx) => {
    const page = (slug) => trx('content_items').where({ entity_type: 'page', slug }).forUpdate().first();
    const version = (id) => (id ? trx('content_versions').where({ id }).first() : null);

    const results = await page('results');
    const home = await page('home');
    if (!results || !home || !home.published_version_id) return;

    const resultsLive = await version(results.published_version_id);
    if (!resultsLive || resultsLive.version_number <= 1) return; // never edited: the defaults already match

    const homeLive = await version(home.published_version_id);
    if (homeLive.body && homeLive.body.impact) return; // already moved

    const src = resultsLive.body || {};
    const moved = {};
    if (src.strip) moved.impact = src.strip;
    Object.keys(src).filter((k) => k.startsWith('metric_')).forEach((k) => { moved[k] = src[k]; });

    let { max } = await trx('content_versions').where({ content_item_id: home.id }).max('version_number as max').first();
    const insert = async (body, published) => {
      max += 1;
      const [row] = await trx('content_versions').insert({
        content_item_id: home.id,
        version_number: max,
        body: JSON.stringify({ ...body, ...moved }),
        author_id: null,
        published_at: published ? trx.fn.now() : null,
      }).returning('*');
      return row;
    };

    const live = await insert(homeLive.body || {}, true);
    let current = live;
    if (home.current_version_id && home.current_version_id !== home.published_version_id) {
      const draft = await version(home.current_version_id);
      if (draft) current = await insert(draft.body || {}, false);
    }
    await trx('content_items').where({ id: home.id }).update({
      published_version_id: live.id,
      current_version_id: current.id,
      status: current.id === live.id ? 'published' : 'draft',
      updated_at: trx.fn.now(),
    });
  });
};

exports.down = async function down() {};
