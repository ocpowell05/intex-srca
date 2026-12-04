/**
 * FILE: public/js/tour.js  (runs in the BROWSER)
 *
 * PURPOSE: The CRM tour for new staff. Loaded on every staff page by views/partials/adminTopbar.ejs.
 *   [data-tour-start]   "Start the tour" links (banner, guide page): hidden without JavaScript, shown here
 *   ?tour=board         runs the board steps on /admin/crm, then offers to open the first contact
 *   ?tour=contact       runs the contact-page steps on /admin/crm/:id
 *   Steps point at [data-tour="…"] elements in views/admin/crm/list.ejs, detail.ejs and adminNav.ejs.
 *   A step whose element is missing or hidden is skipped, so viewers (no Add contact, no drag) and
 *   phones (sidebar folded away) get a shorter tour without extra code.
 *   Finishing or ending the tour posts to /staff/guide/done, which hides the "New here?" banner.
 *   The written guide (/staff/guide) covers the same ground without JavaScript.
 * TALKS TO: POST /staff/guide/done
 */

(function tour() {
  document.querySelectorAll('[data-tour-start]').forEach((el) => { el.hidden = false; });

  const name = new URLSearchParams(window.location.search).get('tour');
  const canDrag = Boolean(document.querySelector('[data-crm-board]')); // editors and admins only
  const canEdit = Boolean(document.querySelector('#note-body, [data-tour="add"]'));

  const STEPS = {
    board: [
      { target: '[data-tour="nav"]', title: 'The staff menu',
        text: 'Every part of the workspace is here. Most day-to-day work happens in Inquiries & contacts, the CRM. A yellow number counts contacts waiting on a reply.' },
      { target: '[data-tour="stale"]', title: 'Needs a response',
        text: 'Turns yellow when an inquiry has gone 5 business days without a reply. Select it to see only those contacts, and again to see everyone. Start each day here.' },
      { target: '[data-tour="kpis"]', title: 'At a glance',
        text: 'Open conversations, new inquiries, and how many partners and donors you have.' },
      { target: '[data-tour="filters"]', title: 'Find someone',
        text: 'Search names, emails and messages, or narrow by type, pillar or owner. Choose “Mine” under owners to see the contacts assigned to you.' },
      { target: '[data-tour="triage"]', title: 'AI triage',
        text: 'Select “Triage new contacts” to have the AI look at every new inquiry at once. It suggests a type, pillar, likely value, owner and whether it’s spam. Cards get “High value” or “Possible spam” tags, and you check the suggestions on each contact page.' },
      { target: '[data-tour="board"]', title: 'The board',
        text: canDrag
          ? 'Each column is a stage, from New to Closed. Drag a card to the next column when the relationship moves on. With a keyboard, focus a card and press Alt + arrow keys.'
          : 'Each column is a stage, from New to Closed. Your account can look but not change things, so ask an admin if you need editor access.' },
      { target: '.crm-card', title: 'A contact card',
        text: 'Name, phone or email, owner, and how many days the contact has sat in this column. A yellow edge means they are waiting on a reply.' },
      { target: '[data-tour="layout"]', title: 'Board or table',
        text: 'Table shows the same contacts as rows, with type, pillar and how long they have waited for a response.' },
      { target: '[data-tour="add"]', title: 'Add a contact',
        text: 'For someone who phoned or met you in person. Inquiries from the website’s Get Involved form arrive on the board by themselves, in New.' },
      { target: '[data-tour="export"]', title: 'Export',
        text: 'Downloads the contacts you are looking at, with the current filters, as a spreadsheet file.' },
    ],
    contact: [
      { target: '[data-tour="stage"]', title: 'Where things stand',
        text: 'The contact’s stage, from New to Closed.' },
      { target: '[data-tour="inquiries"]', title: 'Inquiries',
        text: canEdit
          ? 'Every message they sent through the website. After you reply by email or phone, mark it as responded. That clears “Needs a response”.'
          : 'Every message they sent through the website, and whether someone has replied.' },
      { target: '[data-tour="notes"]', title: 'Notes',
        text: canEdit
          ? 'Write down calls, meetings and next steps so the whole team knows. Tick “I’ve replied” when the note is about your reply, and open inquiries are marked as responded too.'
          : 'Calls, meetings and next steps the team has written down.' },
      { target: '[data-tour="pipeline"]', title: 'Status and owner',
        text: canEdit
          ? 'Change the stage here, or give the contact an owner: the person who follows up. The new owner gets an email.'
          : 'The current stage and who owns the follow-up.' },
      { target: '[data-tour="details"]', title: 'Details',
        text: 'Email, phone, type and pillar. “Other contacts” below lists more people at an organization.' },
      { target: '[data-tour="giving"]', title: 'Giving',
        text: 'Gifts and pledges from donors and partners.' },
      { target: '[data-tour="activity"]', title: 'Activity',
        text: 'Every change to this contact, who made it and when. That’s the CRM. Getting started, in the menu, covers projects, photo consent, the review queue and results.' },
    ],
  };
  if (!STEPS[name]) return;

  const isShown = (el) => el && el.getClientRects().length > 0;
  const steps = STEPS[name]
    .map((s) => ({ ...s, el: document.querySelector(s.target) }))
    .filter((s) => isShown(s.el));
  if (steps.length === 0) return;

  // On the board, the last step can open the first contact and carry on there.
  const firstContact = name === 'board' && document.querySelector('.crm-card__title a');

  const box = document.createElement('div');
  box.className = 'tour';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-labelledby', 'tour-title');
  box.setAttribute('aria-describedby', 'tour-text');
  box.innerHTML = `
    <p class="tour__count" data-count></p>
    <h2 class="tour__title" id="tour-title" tabindex="-1"></h2>
    <p class="tour__text" id="tour-text"></p>
    <div class="tour__actions">
      <button type="button" class="link-button" data-act="end">End tour</button>
      <span class="tour__nav">
        <button type="button" class="btn btn--outline btn--sm" data-act="back">Back</button>
        <button type="button" class="btn btn--primary btn--sm" data-act="next"></button>
      </span>
    </div>`;
  document.body.appendChild(box);

  let index = 0;
  let current = null;

  function place() {
    if (!current) return;
    const gap = 12;
    const margin = 16;
    const r = current.getBoundingClientRect();
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    const phone = window.innerWidth < 640;
    let top;
    if (!phone && r.bottom + gap + h <= window.innerHeight - margin) top = r.bottom + gap;
    else if (!phone && r.top - gap - h >= margin) top = r.top - gap - h;
    else top = window.innerHeight - h - margin; // no room beside it (or a phone): dock at the bottom
    const left = phone ? margin : Math.min(Math.max(r.left, margin), window.innerWidth - w - margin);
    box.style.top = `${Math.round(top)}px`;
    box.style.left = `${Math.round(left)}px`;
  }

  function show(i) {
    index = i;
    const step = steps[i];
    if (current) current.classList.remove('tour-target');
    current = step.el;
    current.classList.add('tour-target');

    const last = i === steps.length - 1;
    box.querySelector('[data-count]').textContent = `${i + 1} of ${steps.length}`;
    box.querySelector('.tour__title').textContent = step.title;
    box.querySelector('.tour__text').textContent = step.text;
    box.querySelector('[data-act="back"]').hidden = i === 0;
    box.querySelector('[data-act="next"]').textContent = !last ? 'Next' : (firstContact ? 'Open a contact' : 'Finish');

    const tall = current.getBoundingClientRect().height > window.innerHeight * 0.5;
    current.scrollIntoView({ block: tall ? 'start' : 'center', behavior: 'instant' });
    place();
    box.querySelector('.tour__title').focus({ preventScroll: true });
  }

  function markDone() {
    const banner = document.querySelector('[data-tutorial-banner]');
    if (banner) banner.remove();
    // If this fails the banner just comes back on the next page; nothing else depends on it.
    return fetch('/staff/guide/done', {
      method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' },
    }).catch(() => {});
  }

  function close() {
    if (current) current.classList.remove('tour-target');
    current = null;
    box.remove();
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place, true);
    document.removeEventListener('keydown', onKey);
    const url = new URL(window.location.href);
    url.searchParams.delete('tour');
    window.history.replaceState(null, '', url);
    markDone();
  }

  function onKey(event) {
    if (event.key === 'Escape') close();
  }

  box.addEventListener('click', (event) => {
    const act = event.target.closest('[data-act]')?.dataset.act;
    if (act === 'end') close();
    if (act === 'back' && index > 0) show(index - 1);
    if (act === 'next') {
      if (index < steps.length - 1) return show(index + 1);
      if (firstContact) {
        const url = new URL(firstContact.href);
        url.searchParams.set('tour', 'contact');
        window.location.href = url;
        return;
      }
      close();
    }
  });
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  document.addEventListener('keydown', onKey);
  show(0);
}());
