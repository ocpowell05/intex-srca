/**
 * FILE: public/js/nav-menu.js  (runs in the BROWSER)
 *
 * PURPOSE: At phone widths, collapse the public nav (views/partials/publicNav.ejs) behind the
 *          Menu button in views/partials/header.ejs. The button opens a panel with every link;
 *          Escape, a tap outside the header, or the button closes it. Wider screens show the nav as usual.
 *          The breakpoint matches the 768px media query in styles.css.
 */

(function () {
  var btn = document.querySelector('.menu-toggle');
  var nav = document.getElementById('site-nav');
  if (!btn || !nav) return;

  var header = btn.closest('.site-header');
  var phone = window.matchMedia('(max-width: 767.98px)');

  function isOpen() {
    return btn.getAttribute('aria-expanded') === 'true';
  }

  function setOpen(open) {
    btn.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
  }

  function close(returnFocus) {
    if (!isOpen()) return;
    setOpen(false);
    if (returnFocus) btn.focus();
  }

  // Switch between the collapsed (phone) and normal nav when the width crosses the breakpoint.
  function applyLayout() {
    btn.hidden = !phone.matches;
    nav.classList.toggle('site-nav--collapsible', phone.matches);
    setOpen(false);
  }

  btn.addEventListener('click', function () {
    setOpen(!isOpen());
    if (isOpen()) {
      var first = nav.querySelector('a, button');
      if (first) first.focus();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close(true);
  });

  document.addEventListener('click', function (e) {
    if (!header.contains(e.target)) close(false);
  });

  // Keyboard users tabbing past the last link leave the menu, so close it behind them.
  nav.addEventListener('focusout', function (e) {
    if (phone.matches && e.relatedTarget && !header.contains(e.relatedTarget)) close(false);
  });

  phone.addEventListener('change', applyLayout);
  applyLayout();
})();
