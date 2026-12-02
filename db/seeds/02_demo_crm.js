/**
 * Demo data for LOCAL DEVELOPMENT: one login per role and a CRM board to click through.
 *
 *   demo-admin@srca.test   admin
 *   demo-editor@srca.test  editor
 *   demo-viewer@srca.test  viewer
 *   Password for all three: DEMO_PASSWORD from .env, or "srca-demo-2026" if unset.
 *   Like every account, each one sets up an authenticator app (MFA) on its first sign-in, which
 *   needs MFA_ENCRYPTION_KEY in .env.
 *
 * Runs only against a database on this computer (DB_HOST localhost) and never with
 * NODE_ENV=production, so demo accounts can't end up on the real site. Skips the CRM data if
 * contacts already exist. All names and organizations are made up; emails use the reserved .test domain.
 */

const bcrypt = require('bcrypt');

const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);

exports.seed = async function seed(knex) {
  const host = process.env.DB_HOST || 'localhost';
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1'].includes(host)) {
    console.log('Skipping demo CRM seed: only runs against a local development database.');
    return;
  }

  const passwordHash = await bcrypt.hash(process.env.DEMO_PASSWORD || 'srca-demo-2026', 12);
  const demoUsers = [
    { name: 'Anna Maeke', email: 'demo-admin@srca.test', role: 'admin' },
    { name: 'John Tovua', email: 'demo-editor@srca.test', role: 'editor' },
    { name: 'Sara Lilo', email: 'demo-viewer@srca.test', role: 'viewer' },
  ];
  await knex('users').insert(demoUsers.map((u) => ({ ...u, password_hash: passwordHash }))).onConflict('email').ignore();
  const users = Object.fromEntries((await knex('users').whereIn('email', demoUsers.map((u) => u.email))).map((u) => [u.role, u]));

  const [{ count }] = await knex('contacts').count({ count: '*' });
  if (Number(count) > 0) {
    console.log('Demo users ready. Skipping demo contacts: the contacts table already has rows.');
    return;
  }

  const contacts = [
    {
      contact: { first_name: 'Grace', last_name: 'Hiele', email: 'grace@pacificlearning.test', organization_name: 'Pacific Learning Trust', type: 'funder', status: 'new', pillar_key: 'education', owner_id: users.admin.id },
      inquiries: [{ interest: 'donate', pillar_key: 'education', message: 'We are interested in supporting community learning opportunities in Guadalcanal. Could you share your current education priorities?', days: 0 }],
    },
    {
      contact: { first_name: 'Peter', last_name: 'Dausabea', email: 'peter.d@example.test', phone: '+677 745 1234', type: 'individual', status: 'new', pillar_key: 'basic_needs' },
      inquiries: [{ interest: 'volunteer', pillar_key: 'basic_needs', message: 'I am a builder in Honiara and would like to help with home repairs on weekends.', days: 9, stale: true }],
    },
    {
      contact: { first_name: 'Mere', last_name: 'Kaitu', email: 'mere@islandenterprise.test', organization_name: 'Island Enterprise Network', type: 'business', status: 'contacted', pillar_key: 'jobs', owner_id: users.admin.id, last_contacted_at: ago(2) },
      inquiries: [{ interest: 'partner', pillar_key: 'jobs', message: 'Exploring connections with locally run businesses. Our members could offer mentoring and supply contracts.', days: 4, responded: 2 }],
      people: [{ name: 'Daniel Rore', title: 'Programs coordinator', email: 'daniel@islandenterprise.test' }],
    },
    {
      contact: { first_name: 'Ruth', last_name: 'Wale', email: 'ruth.wale@example.test', type: 'individual', status: 'contacted', pillar_key: 'education', owner_id: users.editor.id, last_contacted_at: ago(5) },
      inquiries: [{ interest: 'sponsor', pillar_key: 'education', message: "I'd like to sponsor a student's school fees for next year.", days: 8, responded: 5 }],
    },
    {
      contact: { first_name: 'Michael', last_name: 'Fono', email: 'mfono@harborfund.test', organization_name: 'Harbor Community Fund', type: 'funder', status: 'in_conversation', pillar_key: 'basic_needs', owner_id: users.editor.id, last_contacted_at: ago(3) },
      inquiries: [{ interest: 'donate', pillar_key: 'basic_needs', message: 'Please send an overview of current priorities for water and sanitation.', days: 12, responded: 10 }],
      notes: ['Call went well. They fund water projects up to SBD 50,000 per year; next round closes in March.', 'Sent the water tank budget. Follow up in two weeks.'],
      donations: [{ kind: 'pledge', amount: 25000, days: 3, note: 'Water tanks, Malaita' }],
    },
    {
      contact: { first_name: 'Lisa', last_name: 'Tanabose', email: 'lisa@stjohnschurch.test', organization_name: "St John's Women's Fellowship", type: 'organization', status: 'in_conversation', pillar_key: 'basic_needs', owner_id: users.admin.id },
      inquiries: [{ interest: 'partner', pillar_key: 'basic_needs', message: 'Our fellowship would like to help with emergency relief packs after the floods.', days: 7 }],
    },
    {
      contact: { first_name: 'Dr. Helen', last_name: 'Park', email: 'hpark@brightpath.test', organization_name: 'Bright Path University', type: 'university', status: 'partner', pillar_key: 'jobs', owner_id: users.admin.id, last_contacted_at: ago(6) },
      inquiries: [{ interest: 'university_project', pillar_key: 'jobs', message: 'Discussing a potential student team application for the small business bookkeeping project.', days: 30, responded: 28 }],
      people: [{ name: 'Tom Ellis', title: 'Faculty advisor', email: 'tellis@brightpath.test', is_primary: true }],
      notes: ['Agreed in principle. Student team starts in February.'],
    },
    {
      contact: { first_name: 'James', last_name: 'Kilua', email: 'james.kilua@example.test', type: 'individual', status: 'partner', pillar_key: 'education', owner_id: users.editor.id, last_contacted_at: ago(20) },
      inquiries: [{ interest: 'donate', pillar_key: 'education', message: 'Monthly donor. Happy to keep supporting the scholarship fund.', days: 60, responded: 58 }],
      donations: [{ kind: 'gift', amount: 1500, days: 45 }, { kind: 'gift', amount: 1500, days: 15 }],
    },
    {
      contact: { first_name: 'Nancy', last_name: 'Oge', email: 'nancy@northshore.test', organization_name: 'North Shore Circle', type: 'funder', status: 'closed', pillar_key: 'education', owner_id: users.editor.id, last_contacted_at: ago(40) },
      inquiries: [{ interest: 'donate', pillar_key: 'education', message: 'Active support for the education program; asked for progress updates each term.', days: 90, responded: 88 }],
      notes: ['Grant completed and final report sent. Closing for now; revisit next financial year.'],
    },
  ];

  for (const item of contacts) {
    const created = ago(Math.max(...item.inquiries.map((i) => i.days)));
    const [contact] = await knex('contacts').insert({ ...item.contact, created_at: created, updated_at: created }).returning('*');
    await knex('contact_activity').insert({ contact_id: contact.id, activity_type: 'created', to_value: 'Get Involved form', created_at: created });

    for (const i of item.inquiries) {
      const submitted = ago(i.days);
      const respondedAt = i.responded != null ? ago(i.responded) : null;
      const responder = contact.owner_id || users.admin.id;
      await knex('inquiries').insert({
        contact_id: contact.id, type: contact.type, interest: i.interest, pillar_key: i.pillar_key, message: i.message, submitted_at: submitted,
        first_response_at: respondedAt, responded_by: respondedAt ? responder : null,
        stale_flag: Boolean(i.stale), stale_flagged_at: i.stale ? ago(1) : null,
      });
      await knex('contact_activity').insert({ contact_id: contact.id, activity_type: 'inquiry_received', to_value: i.interest, created_at: submitted });
      if (respondedAt) {
        await knex('contact_activity').insert({ contact_id: contact.id, actor_id: responder, activity_type: 'inquiry_responded', created_at: respondedAt });
      }
      if (i.stale) await knex('contact_activity').insert({ contact_id: contact.id, activity_type: 'stale_flagged', created_at: ago(1) });
    }
    for (const p of item.people || []) {
      await knex('contact_people').insert({ contact_id: contact.id, is_primary: false, ...p });
    }
    for (const [n, body] of (item.notes || []).entries()) {
      const at = ago(Math.max(0, (item.inquiries[0].responded ?? 1) - n - 1));
      await knex('contact_notes').insert({ contact_id: contact.id, author_id: contact.owner_id, body, created_at: at, updated_at: at });
      await knex('contact_activity').insert({ contact_id: contact.id, actor_id: contact.owner_id, activity_type: 'note_added', created_at: at });
    }
    for (const d of item.donations || []) {
      const on = ago(d.days);
      await knex('contact_donations').insert({ contact_id: contact.id, kind: d.kind, amount: d.amount, occurred_on: on, note: d.note || null, recorded_by: contact.owner_id });
    }
  }
  console.log(`Demo CRM ready: ${contacts.length} contacts. Sign in as demo-admin@srca.test, demo-editor@srca.test or demo-viewer@srca.test.`);
};
