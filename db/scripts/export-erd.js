/**
 * FILE: db/scripts/export-erd.js — draw the ERD of the live schema
 *
 * PURPOSE: Reads the tables, columns, keys and foreign keys of a PostgreSQL database built by the
 *          migrations in db/migrations/ and prints a Graphviz diagram (DOT) of it: one box per table,
 *          every column with its type, PK / FK / UQ markers, and a line for every foreign key.
 *          Tables are grouped and colored by area (same groups as db/ERD.md). Foreign keys to
 *          users.id that only record who did something are drawn as thin dashed gray lines so the
 *          main relationships stay readable.
 * USED BY: run by hand to make db/erd.pdf / db/erd.png for the project hand-in (see db/README.md).
 *          Point it at a database built from the migrations (never production), e.g.
 *            createdb srca_schema && DB_NAME=srca_schema npx knex migrate:latest
 *            DB_NAME=srca_schema node db/scripts/export-erd.js > erd.dot
 *            dot -Tpdf erd.dot -o db/erd.pdf
 *          Connection settings come from DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME (.env works).
 */

require('dotenv').config({ quiet: true });
const { Client } = require('pg');

// Table groups, in the order they are drawn. A table missing here lands in "Other" (so a new
// migration still shows up), which is the cue to add it to a group.
const GROUPS = [
  { name: 'Accounts', color: '#dbeafe', tables: ['users', 'mfa_recovery_codes', 'user_sessions', 'user_audit_log'] },
  { name: 'Reference data', color: '#e5e7eb', tables: ['pillars', 'pillar_goals', 'public_holidays'] },
  { name: 'CRM', color: '#dcfce7', tables: ['contacts', 'inquiries', 'contact_people', 'contact_notes', 'contact_activity', 'contact_donations'] },
  { name: 'AI assist', color: '#fae8ff', tables: ['inquiry_triage', 'triage_decisions', 'reply_drafts', 'newsletter_drafts'] },
  { name: 'University project board', color: '#ffedd5', tables: ['university_problems', 'university_applications', 'application_team_members', 'rubric_criteria', 'application_scores', 'milestones', 'progress_reports'] },
  { name: 'Site content & CMS', color: '#fef9c3', tables: ['organization_info', 'board_members', 'partners', 'projects', 'businesses', 'stories', 'content_items', 'content_versions', 'documents', 'spending_breakdowns', 'spending_breakdown_lines'] },
  { name: 'Consent & media', color: '#fce7f3', tables: ['consents', 'consent_audit', 'photos', 'photo_consents'] },
  { name: 'Field data & results', color: '#ccfbf1', tables: ['field_entries', 'field_entry_revisions', 'entry_conflicts', 'headline_results', 'result_sources'] },
];

// Invisible ordering edges that stack the groups in two rows, so the diagram fits one landscape
// page (about 1.4 : 1) instead of one very wide row. Pairs whose tables don't exist are skipped.
const LAYOUT_HINTS = [
  ['user_audit_log', 'university_problems'],
  ['inquiry_triage', 'consents'],
  ['reply_drafts', 'field_entries'],
  ['contact_notes', 'field_entries'],
];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const shortType = (t) => t
  .replace('timestamp with time zone', 'timestamptz')
  .replace('timestamp without time zone', 'timestamp')
  .replace('character varying', 'varchar')
  .replace('double precision', 'float8');

async function readSchema(client) {
  const columns = (await client.query(`
    SELECT c.relname AS table, a.attname AS column, a.attnum AS pos,
           format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
      AND c.relname NOT LIKE 'knex_migrations%'
    ORDER BY c.relname, a.attnum`)).rows;

  // Primary keys, unique constraints and foreign keys, one row per (constraint, column).
  const keys = (await client.query(`
    SELECT con.conname AS name, con.contype AS kind, c.relname AS table, a.attname AS column,
           fc.relname AS ref_table, fa.attname AS ref_column, k.ord
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum
    LEFT JOIN pg_class fc ON fc.oid = con.confrelid
    LEFT JOIN pg_attribute fa ON fa.attrelid = con.confrelid AND fa.attnum = con.confkey[k.ord]
    WHERE n.nspname = 'public' AND con.contype IN ('p', 'u', 'f')
      AND c.relname NOT LIKE 'knex_migrations%'
    ORDER BY c.relname, con.conname, k.ord`)).rows;

  return { columns, keys };
}

function toDot({ columns, keys }) {
  const tables = new Map();
  for (const col of columns) {
    if (!tables.has(col.table)) tables.set(col.table, []);
    tables.get(col.table).push({ ...col, marks: new Set() });
  }
  const mark = (table, column, m) => tables.get(table)?.find((c) => c.column === column)?.marks.add(m);
  const fks = [];
  for (const k of keys) {
    if (k.kind === 'p') mark(k.table, k.column, 'PK');
    if (k.kind === 'u') mark(k.table, k.column, 'UQ');
    if (k.kind === 'f') { mark(k.table, k.column, 'FK'); fks.push(k); }
  }

  const known = new Set(GROUPS.flatMap((g) => g.tables));
  const other = [...tables.keys()].filter((t) => !known.has(t));
  const groups = other.length ? [...GROUPS, { name: 'Other', color: '#f3f4f6', tables: other }] : GROUPS;

  const node = (name, color) => {
    const rows = tables.get(name).map((c) => {
      const marks = ['PK', 'FK', 'UQ'].filter((m) => c.marks.has(m)).join(' ');
      const colText = c.marks.has('PK') ? `<B>${esc(c.column)}</B>` : esc(c.column);
      return `<TR><TD ALIGN="LEFT" PORT="${esc(c.column)}">${colText}</TD>`
        + `<TD ALIGN="LEFT"><FONT COLOR="#4b5563">${esc(shortType(c.type))}${c.not_null ? '' : ' ?'}</FONT></TD>`
        // Graphviz rejects an empty <FONT>, so columns without markers get a plain empty cell.
        + `<TD ALIGN="LEFT">${marks ? `<FONT COLOR="#1d4ed8">${marks}</FONT>` : ''}</TD></TR>`;
    }).join('');
    return `  "${name}" [label=<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0" CELLPADDING="3" BGCOLOR="white">`
      + `<TR><TD COLSPAN="3" BGCOLOR="${color}"><B>${esc(name)}</B></TD></TR>${rows}</TABLE>>];`;
  };

  const out = [
    'digraph srca {',
    '  graph [rankdir=TB, newrank=true, fontname="Helvetica", fontsize=28, labelloc=t, nodesep=0.35, ranksep=1.1, pad=0.5,',
    '         label=<<B>SRCA database (PostgreSQL), generated from the migrations: ' + tables.size + ' tables, ' + new Set(fks.map((f) => f.name)).size + ' foreign keys</B><BR/>'
      + '<FONT POINT-SIZE="18">PK primary key · FK foreign key · UQ unique · ? nullable · dashed gray lines: who-did-it links to users.id</FONT>>];',
    '  node [shape=plaintext, fontname="Helvetica", fontsize=11];',
    '  edge [color="#374151", arrowhead=crow, arrowtail=none, penwidth=1.1];',
  ];
  groups.forEach((g, i) => {
    const present = g.tables.filter((t) => tables.has(t));
    if (!present.length) return;
    out.push(`  subgraph cluster_${i} {`, `    label=<<B>${esc(g.name)}</B>>; fontsize=20; style="rounded,filled"; fillcolor="${g.color}40"; color="${g.color}";`);
    present.forEach((t) => out.push('  ' + node(t, g.color)));
    out.push('  }');
  });

  // One edge per foreign key constraint (multi-column keys draw from their first column).
  const seen = new Set();
  for (const f of fks) {
    if (seen.has(f.name)) continue;
    seen.add(f.name);
    const whoDidIt = f.ref_table === 'users' && f.table !== 'mfa_recovery_codes' && f.table !== 'user_audit_log';
    const style = whoDidIt ? ' [style=dashed, color="#9ca3af", penwidth=0.6, constraint=false]' : '';
    // Arrow goes from the referenced (one) side to the referencing (many) side, crow's foot at the many end.
    out.push(`  "${f.ref_table}":"${f.ref_column}" -> "${f.table}":"${f.column}"${style};`);
  }
  for (const [a, b] of LAYOUT_HINTS) {
    if (tables.has(a) && tables.has(b)) out.push(`  "${a}" -> "${b}" [style=invis, weight=5];`);
  }
  out.push('}');
  return out.join('\n');
}

async function main() {
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  await client.connect();
  try {
    process.stdout.write(toDot(await readSchema(client)) + '\n');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
