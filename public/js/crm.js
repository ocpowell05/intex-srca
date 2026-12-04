/**
 * FILE: public/js/crm.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 5 — the CRM's interactive parts. Every form still works without JavaScript.
 *          The project pages (views/admin/projects/*) load it too for the generic parts below
 *          (filters, confirm, error summary); the board code only runs where [data-crm-board] exists.
 *   [data-crm-board]    drag a card to another column to change the contact's status
 *                       (mouse: press and drag; touch: press and hold, then drag;
 *                        keyboard: focus a card and press Alt + Left/Right arrow).
 *                       Saves with POST /admin/crm/:id/status (Accept: application/json); if the save
 *                       fails the card goes back where it was and an error shows.
 *   [data-autosubmit]   form submits as soon as its <select> changes (status / owner on the contact page)
 *   [data-crm-filters]  filter bar applies on change; search applies on Enter
 *   [data-js-hide]      buttons only needed without JavaScript are hidden
 *   [data-confirm]      form asks "are you sure?" before deleting
 *   [data-error-summary] gets focus so screen readers announce form errors
 *   [data-preview-on-change] a form whose date change reloads its preview by submitting through its
 *                       [data-preview] button (a GET), not its main POST button
 *   [data-coord-pair]   on a latitude or longitude input: pasting "lat, lng" (as Google Maps copies it)
 *                       fills both fields, named by data-coord-pair="<lat id>,<lng id>"
 *   [data-busy]         a submit button that starts a slow request (the board's AI triage, or drafting) shows its
 *                       data-busy text ("Drafting…") and can't be pressed twice
 * TALKS TO: /admin/crm routes
 */

(function crm() {
  document.querySelectorAll('[data-js-hide]').forEach((el) => { el.hidden = true; });

  document.querySelectorAll('form[data-autosubmit]').forEach((form) => {
    form.addEventListener('change', (event) => {
      if (event.target.tagName !== 'SELECT') return;
      form.classList.add('is-saving');
      form.requestSubmit();
    });
  });

  document.querySelectorAll('form[data-crm-filters]').forEach((form) => {
    form.addEventListener('change', (event) => {
      if (event.target.type === 'search') return; // search waits for Enter
      form.requestSubmit();
    });
  });

  document.querySelectorAll('form[data-preview-on-change]').forEach((form) => {
    const button = form.querySelector('[data-preview]');
    form.addEventListener('change', () => {
      if (button && form.checkValidity()) form.requestSubmit(button);
    });
  });

  document.querySelectorAll('form[data-confirm]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      if (!window.confirm(form.dataset.confirm)) event.preventDefault();
    });
  });

  document.addEventListener('submit', (event) => {
    const button = event.submitter;
    if (event.defaultPrevented || !button || !button.dataset.busy) return;
    button.textContent = button.dataset.busy;
    setTimeout(() => { button.disabled = true; }); // after the browser has read the form
  });

  const COORD_PAIR = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;
  document.querySelectorAll('[data-coord-pair]').forEach((input) => {
    input.addEventListener('paste', (event) => {
      const text = (event.clipboardData || window.clipboardData)?.getData('text') || '';
      const match = COORD_PAIR.exec(text);
      if (!match) return;
      const [latId, lngId] = input.dataset.coordPair.split(',');
      const lat = document.getElementById(latId);
      const lng = document.getElementById(lngId);
      if (!lat || !lng) return;
      event.preventDefault();
      [, lat.value, lng.value] = match;
      lng.focus();
    });
  });

  const summary = document.querySelector('[data-error-summary]');
  if (summary) summary.focus();

  const board = document.querySelector('[data-crm-board]');
  if (board) initBoard(board);

  // ---------- Board drag and drop ----------
  function initBoard(boardEl) {
    const live = document.querySelector('[data-crm-live]');
    const errorBox = document.querySelector('[data-crm-error]');
    const columns = () => [...boardEl.querySelectorAll('.crm-column')];
    const listOf = (column) => column.querySelector('.crm-column__list');
    const nameOf = (item) => item.querySelector('.crm-card__title a').textContent.trim();

    let drag = null;          // the card being pressed / dragged
    let suppressClick = false; // a drag ends with a pointerup over the link; don't open it
    let scrollFrame = null;

    boardEl.addEventListener('dragstart', (e) => e.preventDefault()); // no native link/image dragging

    boardEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || drag) return;
      const item = e.target.closest('.crm-item');
      if (!item) return;
      drag = { item, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, started: false, touch: e.pointerType !== 'mouse' };
      // Touch needs a short press-and-hold, so a normal swipe still scrolls the page.
      if (drag.touch) {
        drag.timer = setTimeout(() => {
          if (drag && !drag.started) begin();
        }, 300);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!drag) return;
      drag.x = e.clientX;
      drag.y = e.clientY;
      const moved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      if (!drag.started) {
        if (drag.touch) { if (moved > 10) reset(); return; } // finger moved first: it's a scroll
        if (moved < 6) return;
        begin();
      }
      e.preventDefault();
      moveGhost();
      highlight(columnAt(e.clientX, e.clientY));
    }, { passive: false });

    // Stop the page from scrolling under a finger that is dragging a card.
    document.addEventListener('touchmove', (e) => { if (drag && drag.started) e.preventDefault(); }, { passive: false });
    boardEl.addEventListener('contextmenu', (e) => { if (drag) e.preventDefault(); });

    window.addEventListener('pointerup', (e) => {
      if (!drag) return;
      if (drag.started) {
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
        const target = columnAt(e.clientX, e.clientY);
        const { item } = drag;
        reset();
        if (target) moveTo(item, target);
      } else {
        reset();
      }
    });
    window.addEventListener('pointercancel', () => { if (drag) reset(); });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag) reset(); });

    boardEl.addEventListener('click', (e) => {
      if (suppressClick) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    // Keyboard: Alt + Left/Right moves the focused card one column.
    boardEl.addEventListener('keydown', (e) => {
      if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      const item = e.target.closest('.crm-item');
      if (!item) return;
      e.preventDefault();
      const all = columns();
      const target = all[all.indexOf(item.closest('.crm-column')) + (e.key === 'ArrowRight' ? 1 : -1)];
      if (target) moveTo(item, target, { refocus: true });
    });

    function begin() {
      clearTimeout(drag.timer);
      const rect = drag.item.getBoundingClientRect();
      drag.started = true;
      drag.offsetX = drag.startX - rect.left;
      drag.offsetY = drag.startY - rect.top;
      drag.ghost = drag.item.cloneNode(true);
      drag.ghost.classList.add('crm-ghost');
      drag.ghost.setAttribute('aria-hidden', 'true');
      drag.ghost.style.width = `${rect.width}px`;
      document.body.appendChild(drag.ghost);
      drag.item.classList.add('is-dragging');
      document.body.classList.add('crm-is-dragging');
      if (navigator.vibrate && drag.touch) navigator.vibrate(15);
      moveGhost();
      autoScroll();
    }

    function moveGhost() {
      drag.ghost.style.transform = `translate(${drag.x - drag.offsetX}px, ${drag.y - drag.offsetY}px) rotate(2deg)`;
    }

    // Scroll the board sideways (and the page up/down) when dragging near an edge.
    function autoScroll() {
      if (!drag || !drag.started) return;
      const edge = 60;
      const rect = boardEl.getBoundingClientRect();
      if (drag.x < rect.left + edge) boardEl.scrollLeft -= 12;
      else if (drag.x > rect.right - edge) boardEl.scrollLeft += 12;
      if (drag.y < edge) window.scrollBy(0, -12);
      else if (drag.y > window.innerHeight - edge) window.scrollBy(0, 12);
      highlight(columnAt(drag.x, drag.y));
      scrollFrame = requestAnimationFrame(autoScroll);
    }

    function columnAt(x, y) {
      const el = document.elementFromPoint(x, y);
      return el ? el.closest('[data-crm-board] .crm-column') : null;
    }

    function highlight(column) {
      columns().forEach((c) => c.classList.toggle('is-over', c === column && c !== drag?.item.closest('.crm-column')));
    }

    function reset() {
      if (!drag) return;
      clearTimeout(drag.timer);
      cancelAnimationFrame(scrollFrame);
      if (drag.ghost) drag.ghost.remove();
      drag.item.classList.remove('is-dragging');
      document.body.classList.remove('crm-is-dragging');
      columns().forEach((c) => c.classList.remove('is-over'));
      drag = null;
    }

    function updateCounts() {
      columns().forEach((c) => { c.querySelector('[data-count]').textContent = c.querySelectorAll('.crm-item').length; });
    }

    function showError(message) {
      if (!errorBox) return window.alert(message);
      errorBox.querySelector('p').textContent = message;
      errorBox.hidden = false;
      errorBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function setAge(item, label, days) {
      const age = item.querySelector('[data-age]');
      if (!age) return;
      age.title = `${days} day${days === 1 ? '' : 's'} in ${label}`;
      const text = [...age.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
      if (text) text.textContent = String(days);
    }

    async function moveTo(item, column, { refocus = false } = {}) {
      const from = item.closest('.crm-column');
      if (column === from) return;
      const status = column.dataset.status;
      const label = column.dataset.label;
      const name = nameOf(item);
      const before = { next: item.nextSibling, age: item.querySelector('[data-age]')?.cloneNode(true) };

      // Move it on screen straight away; undo if the server says no.
      listOf(column).prepend(item);
      setAge(item, label, 0);
      updateCounts();
      errorBox && (errorBox.hidden = true);
      item.classList.add('is-saving');
      if (refocus) item.querySelector('a').focus();

      try {
        const res = await fetch(`/admin/crm/${item.dataset.id}/status`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ status }),
        });
        const isJson = (res.headers.get('content-type') || '').includes('application/json');
        if (!res.ok || !isJson) {
          throw new Error(res.status === 403 || !isJson
            ? 'You may have been signed out, or your account can’t change statuses. Refresh the page and try again.'
            : 'That status couldn’t be saved.');
        }
        const data = await res.json();
        // Any move out of New counts as a response, so the "needs a response" flag clears.
        if (status !== 'new') {
          const card = item.querySelector('.crm-card');
          card.classList.remove('crm-card--stale');
          card.removeAttribute('title');
        }
        updateSummary(data);
        if (live) live.textContent = data.message;
        item.classList.add('is-saved');
        setTimeout(() => item.classList.remove('is-saved'), 900);
      } catch (err) {
        listOf(from).insertBefore(item, before.next);
        if (before.age) item.querySelector('[data-age]').replaceWith(before.age);
        updateCounts();
        showError(`Couldn’t move ${name}. ${err.message || ''}`.trim());
        if (live) live.textContent = `Couldn’t move ${name}.`;
      } finally {
        item.classList.remove('is-saving');
      }
    }

    function updateSummary({ summary: counts, staleCount }) {
      if (counts) {
        Object.entries(counts).forEach(([key, value]) => {
          const el = document.querySelector(`[data-kpi="${key}"]`);
          if (el) el.textContent = value;
        });
        const stale = document.querySelector('[data-kpi="stale_count"]');
        if (stale) stale.closest('.crm-needs').classList.toggle('crm-needs--on', counts.stale_count > 0);
      }
      const navLink = document.querySelector('.admin-nav__link[href="/admin/crm"]');
      const badge = navLink && navLink.querySelector('.badge');
      if (badge && !staleCount) badge.remove();
      else if (badge) badge.textContent = staleCount;
    }
  }
}());
