/**
 * FILE: public/js/involved.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 4 — the "Help with ..." links on the need cards. Without this script they load
 *          /get-involved?pillar=<key>#inquiry, and the server preselects the area of interest.
 *          With it, the page skips the reload: it sets the "Area of interest" dropdown, updates the
 *          URL to match, and scrolls to the form. Anything already typed in the form is kept.
 */

(function () {
  var form = document.querySelector('#inquiry form');
  var pillarSelect = document.getElementById('pillar');
  if (!form || !pillarSelect) return; // e.g. the success message is showing instead of the form

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  document.querySelectorAll('.need-card__link[data-pillar]').forEach(function (link) {
    link.addEventListener('click', function (e) {
      // Let ctrl/cmd/shift-click open a new tab or window as usual.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();

      pillarSelect.value = link.dataset.pillar;
      history.replaceState(null, '', link.href);

      document.getElementById('inquiry').scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      var firstName = document.getElementById('first_name');
      if (firstName && !firstName.value) firstName.focus({ preventScroll: true });
    });
  });
})();
