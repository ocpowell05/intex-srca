/**
 * FILE: public/js/field/app.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 8 — drives the three field app screens. Each page's <body data-page> picks the code:
 *   home  → greeting, "waiting to sync" summary, recent entries, install button
 *   new   → entry form: type-specific fields, GPS, photos + consent, validation, save to phone
 *   queue → entries on this phone with status, photo progress, last sync result, Sync now
 * Every page also: shows Online/Offline in the header, warns before signing out with unsent
 * entries, caches the project list for offline use, and runs automatic sync (sync.js).
 * Signed out (auth-state.js): every screen still works and entries are saved on the phone; the
 * header shows "Sign in", and after signing in the person chooses to send or delete what they
 * recorded while signed out.
 */

import { saveEntry, getEntry, replaceEntry, deleteEntry, listEntries, listPhotos, updateEntry, pendingSummary, getMeta, setMeta, requestPersistence, SENDING_MESSAGE, photoBlob } from './offline-db.js';
import { syncNow, startAutoSync } from './sync.js';
import { getPosition } from './gps.js';
import { shrinkPhoto } from './photo-uploader.js';
import { checkSession, signOutHere, clearPendingLogout, SIGN_IN_URL } from './auth-state.js';

// Whether this phone can send entries right now; set in main() before any screen code runs.
let auth = { signedIn: true, name: null };

// crypto.randomUUID needs Chrome 92+ / Safari 15.4+; older phones get the same format from random bytes.
function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Chrome can announce "this app can be installed" (beforeinstallprompt) before the home screen has
// finished loading its data, so listen from the moment this file loads and keep the event for the
// Install button. Without this the button missed the event and never appeared.
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  const btn = document.querySelector('[data-install]');
  if (btn) btn.hidden = false;
  document.querySelector('[data-install-android]')?.setAttribute('hidden', '');
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  document.querySelector('[data-install]')?.setAttribute('hidden', '');
  document.querySelector('[data-install-android]')?.setAttribute('hidden', '');
});

const TYPE_LABELS = { visit: 'Project visit', people_served: 'People served', business_metrics: 'Business results', story: 'Story' };

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatSize(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function todayLocal() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// ---------- Shared: connection pill, sign-out guard, lookups ----------

// Online = the phone has a network AND the server answers. Phones report "online" on Wi-Fi with
// no internet (or a weak signal), so the app also checks it can reach the server.
let serverReachable = navigator.onLine;
const isOnline = () => navigator.onLine && serverReachable;

function showConnection() {
  const online = isOnline();
  const pill = $('[data-connection-status]');
  if (pill) {
    pill.innerHTML = `<span class="dot"></span>${online ? 'Online' : 'Offline'}`;
    pill.classList.toggle('is-offline', !online);
  }
  window.dispatchEvent(new CustomEvent('srca:connection', { detail: { online } }));
}

async function checkConnection() {
  if (!navigator.onLine) serverReachable = false;
  else {
    try {
      // The service worker never answers this address, so a reply means the server is reachable.
      await fetch('/field/session.json', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(6000) });
      serverReachable = true;
    } catch {
      serverReachable = false;
    }
  }
  showConnection();
}

function guardSignOut() {
  const form = $('form[action="/logout"]');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    // Stay in the field app (it keeps working signed out, even offline) instead of the server's
    // sign-out redirect to the public home page, which needs a connection.
    e.preventDefault();
    const { entries } = await pendingSummary().catch(() => ({ entries: 0 }));
    if (entries && !window.confirm(`${entries} ${entries === 1 ? 'entry has' : 'entries have'} not been sent yet. They stay on this phone, but sign in again to send them. Sign out anyway?`)) return;
    await signOutHere();
    sessionStorage.setItem('srca-field-flash', navigator.onLine ? 'Signed out' : 'Signed out on this phone. You can keep recording.');
    window.location.href = '/field';
  });
}

// Signed out: swap "Sign out" for "Sign in" and say that recording still works.
function showSignedOutUi() {
  const form = $('form[action="/logout"]');
  if (form) {
    form.outerHTML = `<a href="${SIGN_IN_URL}" class="link-button link-button--light" data-sign-in>Sign in</a>`;
  }
  const hello = $('[data-hello]');
  if (hello) hello.textContent = 'Hi there';
  $('#main')?.insertAdjacentHTML('afterbegin', `<p class="sync-message is-warn" role="status" data-signed-out-note>
    You're signed out. Keep recording: everything is saved on this phone.
    <a href="${SIGN_IN_URL}" data-sign-in>Sign in</a> with Wi-Fi or data to send it.</p>`);
  $$('[data-sign-in]').forEach((a) => a.addEventListener('click', async (e) => {
    e.preventDefault();
    if (!navigator.onLine) {
      window.alert('Signing in needs Wi-Fi or mobile data. Your entries stay on this phone until then.');
      return;
    }
    await clearPendingLogout();
    window.location.href = SIGN_IN_URL;
  }));
}

// Signed in with entries recorded while signed out: let the person send or delete them.
async function showHeldChoice() {
  if (sessionStorage.getItem('srca-held-later')) return;
  const held = (await listEntries()).filter((e) => e.sync === 'waiting' && e.recorded_signed_out && !e.sending);
  if (!held.length) return;
  const n = held.length;
  const what = n === 1 ? '1 entry was' : `${n} entries were`;
  const who = auth.name ? ` as ${escapeHtml(auth.name.split(' ')[0])}` : '';
  $('#main')?.insertAdjacentHTML('afterbegin', `<div class="sync-message is-warn" role="region" aria-label="Entries recorded while signed out" data-held>
    <p>${what} recorded on this phone while signed out. Send ${n === 1 ? 'it' : 'them'}${who}?</p>
    <button type="button" class="btn btn--primary btn--block" data-held-send>Send ${n === 1 ? 'it' : `all ${n}`}</button>
    <button type="button" class="btn btn--outline btn--block" data-held-delete>Delete ${n === 1 ? 'it' : 'them'}</button>
    <button type="button" class="link-button" data-held-later>Decide later</button>
  </div>`);
  const box = $('[data-held]');
  const close = () => { box.hidden = true; };
  $('[data-held-send]', box).addEventListener('click', async () => {
    await Promise.all(held.map((e) => updateEntry(e.client_uuid, { recorded_signed_out: false })));
    close();
    syncNow();
  });
  $('[data-held-delete]', box).addEventListener('click', async () => {
    if (!window.confirm(`Delete ${n === 1 ? 'this entry' : `these ${n} entries`} and ${n === 1 ? 'its' : 'their'} photos from this phone? This can't be undone.`)) return;
    for (const e of held) await deleteEntry(e.client_uuid).catch(() => {});
    sessionStorage.setItem('srca-field-flash', n === 1 ? 'Entry deleted' : `${n} entries deleted`);
    window.location.reload();
  });
  $('[data-held-later]', box).addEventListener('click', () => {
    sessionStorage.setItem('srca-held-later', '1'); // asks again the next time the app is opened
    close();
  });
}

// The project/business lists: fresh from the server when online, otherwise the saved copy.
async function loadLookups() {
  try {
    const res = await fetch('/field/lookups.json', { credentials: 'same-origin' });
    if (res.ok && !res.redirected) {
      const data = await res.json();
      await setMeta('lookups', data);
      return data;
    }
  } catch { /* offline: use the saved copy */ }
  return (await getMeta('lookups')) || { projects: [], businesses: [], pillars: [] };
}

function entryTitle(entry, lookups) {
  if (entry.entry_type === 'story' && entry.story_title) return entry.story_title;
  const list = entry.entry_type === 'business_metrics' ? lookups.businesses : lookups.projects;
  const id = entry.entry_type === 'business_metrics' ? entry.business_id : entry.project_id;
  return (list || []).find((x) => x.id === id)?.name || entry.label || 'Entry';
}

function entryStatus(entry, photos) {
  const photosLeft = photos.filter((p) => p.upload !== 'done').length;
  if (entry.sync === 'conflict') return { cls: 'status-pill--danger', text: 'Needs review' };
  if (entry.needs_fix) return { cls: 'status-pill--danger', text: 'Needs fixing · Edit' };
  if (entry.sync === 'sent' && !photosLeft) return { cls: '', text: 'Sent' };
  if (entry.sync === 'sent') return { cls: 'status-pill--warning', text: `Sending ${photosLeft} photo${photosLeft === 1 ? '' : 's'}` };
  if (entry.sending) return { cls: 'status-pill--warning', text: 'Checking with server' };
  if (entry.recorded_signed_out) return { cls: 'status-pill--warning', text: 'Recorded signed out · Edit' };
  return { cls: 'status-pill--warning', text: 'Waiting · Edit' };
}

async function renderEntryList(listEl, emptyEl, { limit, onlyUnsent }) {
  const lookups = (await getMeta('lookups')) || {};
  let entries = await listEntries();
  const withPhotos = await Promise.all(entries.map(async (e) => ({ e, photos: await listPhotos(e.client_uuid) })));
  let rows = withPhotos;
  if (onlyUnsent) rows = rows.filter(({ e, photos }) => e.sync !== 'sent' || photos.some((p) => p.upload !== 'done'));
  if (limit) rows = rows.slice(0, limit);
  emptyEl.hidden = rows.length > 0;
  listEl.innerHTML = rows.map(({ e, photos }) => {
    const s = entryStatus(e, photos);
    const detail = [TYPE_LABELS[e.entry_type], formatDate(e.recorded_at), photos.length ? `${photos.length} photo${photos.length === 1 ? '' : 's'}` : '']
      .filter(Boolean).join(' · ');
    const progress = photos.filter((p) => p.upload === 'uploading' && p.size)
      .map((p) => `<div class="progress" role="progressbar" aria-label="Photo upload" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((p.bytes_sent / p.size) * 100)}"><span style="width:${Math.round((p.bytes_sent / p.size) * 100)}%"></span></div>`).join('');
    const inner = `<div class="entry-row__main"><span class="entry-row__title">${escapeHtml(entryTitle(e, lookups))}</span>
      <span class="entry-row__detail">${escapeHtml(detail)}</span>${progress}</div>
      <span class="status-pill ${s.cls}">${escapeHtml(s.text)}</span>`;
    // Not sent yet → tap to fix or delete it.
    return e.sync === 'waiting' && !e.sending
      ? `<li><a class="entry-row entry-row--link" href="/field/new?edit=${encodeURIComponent(e.client_uuid)}" aria-label="Edit ${escapeHtml(entryTitle(e, lookups))}">${inner}</a></li>`
      : `<li class="entry-row">${inner}</li>`;
  }).join('');
}

// ---------- Home ----------

async function initHome() {
  let syncing = false; // a sync is running right now (spinner on the sync box)
  const summaryEl = $('[data-sync-summary]');
  const cardEl = $('[data-sync-card]');
  async function render() {
    const p = await pendingSummary();
    const online = isOnline();
    // Green only when online and nothing is waiting; offline is always yellow and says so.
    cardEl.classList.toggle('is-clear', !p.entries && online);
    cardEl.classList.toggle('is-alert', p.conflicts > 0);
    const status = p.conflicts
      ? `${p.conflicts} ${p.conflicts === 1 ? 'entry needs' : 'entries need'} review`
      : p.entries ? `${p.entries} waiting to sync` : 'Everything is sent';
    if (syncing) {
      summaryEl.innerHTML = `<span class="spinner" aria-hidden="true"></span>Syncing… ${p.entries ? `${p.entries} waiting` : ''}`;
    } else {
      summaryEl.textContent = online ? status : `Offline · ${status}`;
    }
    cardEl.classList.toggle('is-busy', syncing);
    await renderEntryList($('[data-recent]'), $('[data-empty]'), { limit: 5 });
  }
  window.addEventListener('srca:sync', (e) => { syncing = e.detail?.state === 'syncing'; render(); });
  window.addEventListener('srca:connection', render);
  await render();

  // Offer an install button when Chrome says the app can be installed. Safari has no install
  // prompt, so on an iPhone/iPad (not yet installed) explain Share → Add to Home Screen instead.
  // If Chrome has not offered the prompt (already dismissed, or still checking), Android users get
  // the manual steps: Chrome menu, then Install app / Add to Home screen.
  const btn = $('[data-install]');
  if (installPrompt) btn.hidden = false;
  btn.addEventListener('click', async () => {
    if (!installPrompt) return;
    btn.hidden = true;
    const prompt = installPrompt;
    installPrompt = null;
    prompt.prompt();
    await prompt.userChoice.catch(() => null);
  });
  const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  const installed = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const hint = $('[data-install-ios]');
  if (hint && iOS && !installed) hint.hidden = false;
  const androidHint = $('[data-install-android]');
  if (androidHint && android && !installed && !installPrompt) androidHint.hidden = false;
}

// ---------- New entry / edit entry ----------

// Consent fields inside a container (a photo row or the story's "person in the story" box).
function wireConsent(root, noun) {
  $('[data-minor]', root).addEventListener('change', (e) => {
    $('[data-guardian]', root).hidden = !e.target.checked;
    $('[data-agreed-text]', root).textContent = e.target.checked
      ? `Their parent or guardian agreed to SRCA sharing this ${noun}`
      : `They agreed to SRCA sharing this ${noun}`;
  });
}

function readConsentFrom(root) {
  const minor = $('[data-minor]', root).checked;
  const name = $('[data-subject-name]', root).value.trim();
  const guardian = $('[data-guardian-name]', root).value.trim();
  const now = new Date().toISOString();
  return {
    subject_name: name,
    subject_is_minor: minor,
    given_by_name: minor ? guardian : name,
    relationship: minor ? 'guardian' : 'self',
    method: 'verbal',
    scope: 'website',
    given_at: now,
    guardian_name: minor ? guardian : null,
    guardian_consent_at: minor ? now : null,
    agreed: $('[data-agreed]', root).checked,
  };
}

function fillConsent(root, consent) {
  if (!consent) return;
  $('[data-subject-name]', root).value = consent.subject_name || '';
  $('[data-minor]', root).checked = !!consent.subject_is_minor;
  $('[data-minor]', root).dispatchEvent(new Event('change'));
  $('[data-guardian-name]', root).value = consent.guardian_name || '';
  $('[data-agreed]', root).checked = !!consent.agreed;
}

function consentErrors(consent, label, root) {
  const errors = [];
  if (!consent.subject_name) errors.push([null, `${label}: enter the person's name`, $('[data-subject-name]', root)]);
  if (consent.subject_is_minor && !consent.guardian_name) errors.push([null, `${label}: enter the parent or guardian's name`, $('[data-guardian-name]', root)]);
  if (!consent.agreed) errors.push([null, `${label}: confirm consent`, $('[data-agreed]', root)]);
  return errors;
}

async function initNewEntry() {
  const form = $('[data-entry-form]');
  const lookups = await loadLookups();
  const photos = []; // { upload_id, blob, size, mime_type, taken_at, el }
  const editUuid = new URLSearchParams(location.search).get('edit');
  let editing = null;

  // Fill the project and business dropdowns.
  for (const sel of $$('select[data-lookup]')) {
    const items = lookups[sel.dataset.lookup] || [];
    sel.insertAdjacentHTML('beforeend', items.map((x) => `<option value="${x.id}">${escapeHtml(x.name)}${x.province ? ` · ${escapeHtml(x.province)}` : ''}</option>`).join(''));
    if (!items.length) sel.insertAdjacentHTML('beforeend', '<option value="" disabled>Connect once to download the list</option>');
  }

  form.date.value = todayLocal();
  form.period_month.value = todayLocal().slice(0, 7);

  // Show only the fields that belong to the chosen entry type.
  const type = () => form.entry_type.value;
  function showTypeFields() {
    for (const el of $$('[data-show-for]')) el.hidden = !el.dataset.showFor.split(' ').includes(type());
    for (const el of $$('[data-required-for]')) el.hidden = el.dataset.requiredFor !== type();
  }
  form.addEventListener('change', (e) => { if (e.target.name === 'entry_type') showTypeFields(); });

  const storyConsent = $('[data-story-consent]');
  wireConsent(storyConsent, 'story');

  // GPS: starts automatically for new entries; never blocks saving.
  let gps = null;
  const gpsBox = $('[data-gps]');
  const gpsText = $('[data-gps-text]');
  const gpsRetry = $('[data-gps-retry]');
  async function findLocation() {
    gpsRetry.hidden = true;
    gpsText.textContent = 'Finding your location…';
    gpsBox.className = 'gps-row';
    const pos = await getPosition();
    if (pos && !pos.error) {
      gps = pos;
      gpsText.textContent = `Location captured (±${pos.accuracy} m)`;
      gpsBox.classList.add('is-ok');
    } else {
      gps = null;
      gpsText.textContent = pos?.error === 'denied' ? 'Location is blocked. Allow location for this site in your browser settings (Chrome: site settings; iPhone: Settings → Privacy → Location Services → Safari Websites) to record GPS.' : 'No GPS fix yet. You can still save.';
      gpsBox.classList.add('is-warn');
      gpsRetry.hidden = false;
    }
  }
  gpsRetry.addEventListener('click', findLocation);

  // Photos: shown with a consent box for each one that shows people.
  const list = $('[data-photo-list]');
  const tpl = $('[data-photo-template]');
  function addPhotoItem({ upload_id: uploadId, blob, size, mime_type: mime, taken_at: takenAt, shows_people: showsPeople = true, consent = null }) {
    const li = tpl.content.firstElementChild.cloneNode(true);
    const photo = { upload_id: uploadId, blob, size, mime_type: mime || 'image/jpeg', taken_at: takenAt, el: li };
    const url = URL.createObjectURL(blob);  // blob comes from shrinkPhoto or photoBlob()
    $('img', li).src = url;
    $('img', li).alt = `Photo ${photos.length + 1}`;
    $('[data-photo-size]', li).textContent = formatSize(size);
    $('[data-shows-people]', li).checked = showsPeople;
    $('[data-consent]', li).hidden = !showsPeople;
    $('[data-shows-people]', li).addEventListener('change', (e) => { $('[data-consent]', li).hidden = !e.target.checked; });
    wireConsent(li, 'photo');
    fillConsent(li, consent);
    $('[data-photo-remove]', li).addEventListener('click', () => {
      photos.splice(photos.indexOf(photo), 1);
      URL.revokeObjectURL(url);
      li.remove();
    });
    photos.push(photo);
    list.append(li);
  }
  for (const input of $$('[data-photo-input]')) {
    input.addEventListener('change', async () => {
      const problems = [];
      for (const file of input.files) {
        try {
          const blob = await shrinkPhoto(file);
          addPhotoItem({ upload_id: newId(), blob, size: blob.size, taken_at: new Date(file.lastModified || Date.now()).toISOString() });
        } catch (err) {
          problems.push([null, `${file.name || 'Photo'}: ${err.message}`]);
        }
      }
      if (problems.length) showErrors(problems);
      input.value = '';
    });
  }

  function photoConsent(photo) {
    const showsPeople = $('[data-shows-people]', photo.el).checked;
    return showsPeople ? { shows_people: true, consent: readConsentFrom(photo.el) } : { shows_people: false, consent: null };
  }

  // Edit mode: load an entry that has not been sent yet.
  if (editUuid) {
    editing = await getEntry(editUuid);
    if (!editing) {
      showErrors([[null, 'That entry is no longer on this phone.']]);
      form.hidden = true;
      return;
    }
    if (editing.sync !== 'waiting') {
      showErrors([[null, 'That entry was already sent, so it can no longer be changed here. Ask a reviewer to correct it.']]);
      form.hidden = true;
      return;
    }
    if (editing.sending) {
      showErrors([[null, `${SENDING_MESSAGE}.`]]);
      form.hidden = true;
      return;
    }
    $('[data-form-title]').textContent = 'Edit entry';
    if (editing.needs_fix && editing.last_error) showErrors([[null, `The server could not save this entry: ${editing.last_error}. Fix it and save again.`]]);
    document.title = 'Edit entry · SRCA Field';
    form.querySelector(`input[name="entry_type"][value="${editing.entry_type}"]`).checked = true;
    if (editing.project_id) form.project_id.value = String(editing.project_id);
    if (editing.business_id) form.business_id.value = String(editing.business_id);
    form.date.value = (editing.recorded_at || '').slice(0, 10) || todayLocal();
    if (editing.period_month) form.period_month.value = editing.period_month.slice(0, 7);
    for (const k of ['people_served', 'employees', 'hours', 'monthly_revenue']) if (editing[k] != null) form[k].value = editing[k];
    form.note.value = editing.note || '';
    form.story_title.value = editing.story_title || '';
    form.story_body.value = editing.story_body || '';
    fillConsent(storyConsent, editing.story_consent);
    for (const p of await listPhotos(editUuid)) {
      const blob = photoBlob(p);
      if (blob) addPhotoItem({ ...p, blob });
    }
    if (editing.lat != null) {
      gps = { lat: editing.lat, lng: editing.lng, accuracy: editing.gps_accuracy_m };
      gpsText.textContent = `Location kept from when it was recorded (±${editing.gps_accuracy_m ?? '?'} m)`;
      gpsBox.classList.add('is-ok');
    } else {
      findLocation();
    }
    const del = $('[data-delete]');
    del.hidden = false;
    del.addEventListener('click', async () => {
      if (!window.confirm('Delete this entry and its photos from this phone? This cannot be undone.')) return;
      try {
        await deleteEntry(editUuid);
        sessionStorage.setItem('srca-field-flash', 'Entry deleted');
        window.location.href = '/field';
      } catch (err) {
        showErrors([[null, err.message]]);
      }
    });
  } else {
    findLocation();
  }
  showTypeFields();

  function validate() {
    const errors = [];
    const t = type();
    const num = (name) => (form[name].value === '' ? null : Number(form[name].value));
    if (t === 'business_metrics') {
      if (!form.business_id.value) errors.push(['business_id', 'Choose a business']);
      if (!form.period_month.value) errors.push(['period_month', 'Choose the month these numbers cover']);
      if (num('employees') === null || num('employees') < 0) errors.push(['employees', 'Enter the number of employees']);
    } else if (!form.project_id.value) {
      errors.push(['project_id', 'Choose a project']);
    }
    if (t === 'people_served' && (num('people_served') === null || num('people_served') < 0)) errors.push(['people_served', 'Enter how many people were served']);
    if (t === 'story') {
      if (!form.story_title.value.trim()) errors.push(['story_title', 'Give the story a title']);
      if (!form.story_body.value.trim()) errors.push(['story_body', 'Write the story']);
      errors.push(...consentErrors(readConsentFrom(storyConsent), 'Person in the story', storyConsent));
    }
    if (!form.date.value) errors.push(['date', 'Enter the date']);
    photos.forEach((p, i) => {
      const { shows_people: sp, consent } = photoConsent(p);
      if (sp) errors.push(...consentErrors(consent, `Photo ${i + 1}`, p.el));
    });
    return errors;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errors = validate();
    showErrors(errors);
    if (errors.length) return;

    const t = type();
    const metrics = t === 'business_metrics';
    const num = (name) => (form[name].value === '' ? null : Number(form[name].value));
    const timeNow = editing?.recorded_at ? new Date(editing.recorded_at).toTimeString().slice(0, 8) : new Date().toTimeString().slice(0, 8);
    const entry = {
      client_uuid: editing ? editing.client_uuid : newId(),
      entry_type: t,
      project_id: metrics ? null : Number(form.project_id.value),
      business_id: metrics ? Number(form.business_id.value) : null,
      period_month: metrics ? `${form.period_month.value}-01` : null,
      people_served: t === 'visit' || t === 'people_served' ? num('people_served') : null,
      employees: metrics ? num('employees') : null,
      hours: metrics ? num('hours') : null,
      monthly_revenue: metrics ? num('monthly_revenue') : null,
      lat: gps?.lat ?? null,
      lng: gps?.lng ?? null,
      gps_accuracy_m: gps?.accuracy ?? null,
      gps_source: gps ? 'device' : null,
      note: form.note.value.trim() || null,
      recorded_at: new Date(`${form.date.value}T${timeNow}`).toISOString(),
      base_version: editing?.base_version ?? null, // edits of a synced entry would carry the server version
      story_title: t === 'story' ? form.story_title.value.trim() : null,
      story_body: t === 'story' ? form.story_body.value.trim() : null,
      story_consent: t === 'story' ? readConsentFrom(storyConsent) : null,
      label: form[metrics ? 'business_id' : 'project_id'].selectedOptions[0]?.textContent || null,
      // Signed out now (or when first recorded): held until the person signs in and chooses to send it.
      recorded_signed_out: Boolean(editing?.recorded_signed_out) || !auth.signedIn,
    };
    const photoRows = photos.map((p) => {
      const { shows_people: sp, consent } = photoConsent(p);
      return { upload_id: p.upload_id, blob: p.blob, size: p.size, mime_type: p.mime_type, taken_at: p.taken_at, shows_people: sp, consent };
    });

    const btn = $('[data-save]');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      if (editing) await replaceEntry(entry, photoRows);
      else await saveEntry(entry, photoRows);
      requestPersistence();
      sessionStorage.setItem('srca-field-flash', editing ? 'Changes saved on this phone ✓' : 'Saved on this phone ✓');
      syncNow();
      window.location.href = '/field';
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'Save';
      showErrors([[null, editing ? err.message : `Could not save on this phone: ${err.message}. Free up space and try again.`]]);
    }
  });

  function showErrors(errs) {
    $$('.field--error').forEach((el) => el.classList.remove('field--error'));
    const box = $('[data-errors]');
    box.hidden = !errs.length;
    $('[data-error-list]').innerHTML = errs.map(([, msg]) => `<li>${escapeHtml(msg)}</li>`).join('');
    errs.forEach(([name, , el]) => (el || (name && form[name]))?.closest?.('.field')?.classList.add('field--error'));
    if (errs.length) box.focus();
  }
}

// ---------- Sync queue ----------

async function initQueue() {
  await loadLookups();
  const msgEl = $('[data-sync-message]');
  const btn = $('[data-sync-now]');
  const MESSAGE_CLASS = { done: 'is-ok', offline: 'is-warn', 'signed-out': 'is-warn', 'not-ready': 'is-warn', error: 'is-alert' };

  function showMessage({ state, message, at }) {
    msgEl.className = `sync-message ${MESSAGE_CLASS[state] || ''}`;
    msgEl.textContent = at ? `${message} (${new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})` : message;
    if (state === 'syncing') msgEl.insertAdjacentHTML('afterbegin', '<span class="spinner" aria-hidden="true"></span>');
  }
  async function render(detail) {
    if (detail) showMessage(detail);
    btn.disabled = detail?.state === 'syncing';
    if (detail?.state === 'syncing') btn.innerHTML = '<span class="spinner" aria-hidden="true"></span>Syncing…';
    else btn.textContent = 'Sync now';
    btn.setAttribute('aria-busy', String(detail?.state === 'syncing'));
    await renderEntryList($('[data-queue]'), $('[data-empty]'), { onlyUnsent: true });
  }

  window.addEventListener('srca:sync', (e) => render(e.detail));
  btn.addEventListener('click', () => syncNow());
  const last = await getMeta('last_sync');
  showMessage(last || { state: navigator.onLine ? 'idle' : 'offline', message: navigator.onLine ? 'Ready to sync.' : 'No connection. Entries are saved on this phone.' });
  await render();
}

// ---------- Start ----------

async function main() {
  // Installs the app on the phone for offline use (public/service-worker.js, scope /field).
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/service-worker.js', { scope: '/field' }).catch(() => {});
  showConnection();
  checkConnection();
  window.addEventListener('online', checkConnection);
  window.addEventListener('offline', checkConnection);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkConnection(); });
  setInterval(() => { if (document.visibilityState === 'visible') checkConnection(); }, 30000);
  guardSignOut();
  auth = await checkSession();
  if (!auth.signedIn) showSignedOutUi();
  else {
    const hello = $('[data-hello]');
    if (hello && auth.name) hello.textContent = `Hi, ${auth.name.split(' ')[0]}`;
  }

  const flash = sessionStorage.getItem('srca-field-flash');
  if (flash) {
    sessionStorage.removeItem('srca-field-flash');
    const main = $('#main');
    main.insertAdjacentHTML('afterbegin', `<p class="toast" role="status">${escapeHtml(flash)}</p>`);
    setTimeout(() => $('.toast')?.remove(), 4000);
  }

  const page = document.body.dataset.page;
  if (page === 'home') { loadLookups(); await initHome(); }
  if (page === 'new') await initNewEntry();
  if (page === 'queue') await initQueue();
  if (auth.signedIn && (page === 'home' || page === 'queue')) await showHeldChoice();
  startAutoSync();
}

main().catch((err) => {
  console.error(err);
  $('#main')?.insertAdjacentHTML('afterbegin', `<p class="error-summary">Something went wrong: ${escapeHtml(err.message)}. Your saved entries are safe.</p>`);
});
