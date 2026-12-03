/**
 * FILE: public/js/admin-nav.js  (runs in the BROWSER)
 *
 * PURPOSE: Staff sidebar (views/partials/adminNav.ejs) and its two buttons.
 *   Desktop (wider than 900px): the chevron button at the top of the sidebar (data-admin-collapse,
 *     adminNav.ejs) collapses the sidebar to icons and back. The choice is remembered in this browser
 *     (localStorage, per-viewer convenience).
 *   900px and narrower: like the public site's menu. The "Menu" / "Close" button at the right of the
 *     top bar (data-admin-menu, adminTopbar.ejs) opens the links as a panel below the top bar. Escape,
 *     a tap outside, or the button closes it. The breakpoint matches the 900px queries in styles.css,
 *     which also show only the button that fits the screen size.
 *   Without JavaScript both buttons stay hidden and the sidebar keeps its plain layout (full sidebar,
 *     or a strip on small screens).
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

    var sidebar = document.getElementById('admin-sidebar');
    if (!sidebar) return;

    // Desktop: collapse to icons and back.
    var collapseBtn = sidebar.querySelector('[data-admin-collapse]');
    if (collapseBtn) {
      var showCollapsed = function () {
        var collapsed = root.classList.contains('admin-collapsed');
        var text = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
        collapseBtn.setAttribute('aria-expanded', String(!collapsed));
        collapseBtn.setAttribute('aria-label', text);
        collapseBtn.title = text;
      };
      collapseBtn.addEventListener('click', function () {
        var collapsed = root.classList.toggle('admin-collapsed');
        save(collapsed ? 'collapsed' : 'open');
        showCollapsed();
      });
      showCollapsed();
      collapseBtn.hidden = false;
    }

    // Small screens: the top bar's "Menu" button opens the links as a panel.
    var btn = document.querySelector('[data-admin-menu]');
    var topbar = document.querySelector('.admin-topbar');
    if (!btn || !topbar) return;
    var label = btn.querySelector('[data-admin-menu-label]');
    var small = window.matchMedia('(max-width: 900px)');

    function isOpen() { return sidebar.classList.contains('is-open'); }

    function setOpen(open, returnFocus) {
      if (open) {
        // Drop the panel from the bottom of the top bar, wherever the page is scrolled to.
        var bar = topbar.getBoundingClientRect();
        sidebar.style.top = (bar.bottom + window.scrollY) + 'px';
      } else {
        sidebar.style.top = '';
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

    btn.addEventListener('click', function () { setOpen(!isOpen()); });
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
    // Resizing past the breakpoint closes the panel, so the desktop sidebar comes back as normal.
    small.addEventListener('change', function () { setOpen(false); });

    setOpen(false);
    btn.hidden = false;
  });
})();
