/**
 * FILE: public/js/admin-nav.js  (runs in the BROWSER)
 *
 * PURPOSE: Staff sidebar (views/partials/adminNav.ejs) controlled by the button in adminTopbar.ejs.
 *   Desktop (wider than 900px): the button sits at the left of the top bar and collapses the sidebar
 *     to icons and back. The choice is remembered in this browser (localStorage, per-viewer convenience).
 *   900px and narrower: like the public site's menu. The button sits at the right of the top bar
 *     ("Menu" / "Close") and opens the links as a panel below the top bar. Escape, a tap outside, or
 *     the button closes it. The breakpoint matches the 900px queries in styles.css.
 *   Without JavaScript the sidebar keeps its plain layout (full sidebar, or a strip on small screens).
 *   Log out (form[data-logout-confirm] in adminTopbar.ejs) asks "Log out of the staff workspace?" first;
 *     Cancel keeps the person signed in. Without JavaScript it logs out straight away.
 *
 * Loaded WITHOUT defer at the top of adminNav.ejs, so the saved collapsed state is applied before
 * the sidebar is drawn (no flash of the wide sidebar). Everything else waits for the page to load.
 */

(function () {
  var root = document.documentElement;
  var KEY = 'srca.adminSidebar';
  var read = function () { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  var save = function (value) { try { localStorage.setItem(KEY, value); } catch (e) { /* private mode etc. */ } };

  root.classList.add('admin-js');
  if (read() === 'collapsed') root.classList.add('admin-collapsed');

  document.addEventListener('DOMContentLoaded', function () {
    // Ask before logging out (top bar). Bound before the menu checks below so it always runs.
    document.querySelectorAll('form[data-logout-confirm]').forEach(function (form) {
      form.addEventListener('submit', function (event) {
        if (!window.confirm(form.dataset.logoutConfirm)) event.preventDefault();
      });
    });

    var btn = document.querySelector('[data-admin-menu]');
    var sidebar = document.getElementById('admin-sidebar');
    var topbar = document.querySelector('.admin-topbar');
    if (!btn || !sidebar || !topbar) return;
    var label = btn.querySelector('[data-admin-menu-label]');
    var small = window.matchMedia('(max-width: 900px)');

    function isOpen() { return sidebar.classList.contains('is-open'); }

    function setOpen(open, returnFocus) {
      if (open) {
        // Drop the panel from the bottom of the top bar, wherever the page is scrolled to.
        var bar = topbar.getBoundingClientRect();
        sidebar.style.top = (bar.bottom + window.scrollY) + 'px';
      }
      sidebar.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', String(open));
      label.textContent = open ? 'Close' : 'Menu';
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (open) {
        var first = sidebar.querySelector('nav a');
        if (first) first.focus();
      } else if (returnFocus) {
        btn.focus();
      }
    }

    // Button text, position and state for the current screen size.
    function applyLayout() {
      sidebar.classList.remove('is-open');
      sidebar.style.top = '';
      btn.dataset.mode = small.matches ? 'menu' : 'collapse';
      if (small.matches) {
        setOpen(false);
      } else {
        var collapsed = root.classList.contains('admin-collapsed');
        label.textContent = '';
        btn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
        btn.setAttribute('aria-expanded', String(!collapsed));
      }
    }

    btn.addEventListener('click', function () {
      if (small.matches) return setOpen(!isOpen());
      var collapsed = root.classList.toggle('admin-collapsed');
      save(collapsed ? 'collapsed' : 'open');
      applyLayout();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) setOpen(false, true);
    });
    document.addEventListener('click', function (e) {
      if (isOpen() && !sidebar.contains(e.target) && !btn.contains(e.target)) setOpen(false);
    });
    // Keyboard users tabbing out of the panel leave the menu, so close it behind them.
    sidebar.addEventListener('focusout', function (e) {
      if (isOpen() && e.relatedTarget && !sidebar.contains(e.relatedTarget) && !btn.contains(e.relatedTarget)) setOpen(false);
    });

    btn.hidden = false;
    small.addEventListener('change', applyLayout);
    applyLayout();
  });
})();
