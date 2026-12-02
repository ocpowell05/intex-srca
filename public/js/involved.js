/**
 * FILE: public/js/involved.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 4 — small upgrades to the Get Involved page. Without this script everything still
 *          works through normal links and the server-rendered form.
 *
 *   1. "Help with ..." links on the need cards: without the script they load
 *      /get-involved?pillar=<key>#inquiry and the server preselects the area of interest. With it,
 *      the page skips the reload: it sets the "Area of interest" dropdown, updates the URL to
 *      match, and scrolls to the form. Anything already typed in the form is kept.
 *   2. Organization field: hidden until a non-individual type is chosen (so also before any choice),
 *      then shown as required, labeled "University name" for universities and "Organization name" otherwise.
 *      Labels match orgLabelFor() in controllers/involved.controller.js.
 */

(function () {
  var form = document.querySelector('#inquiry form');
  if (!form) return; // the success message is showing instead of the form

  // --- 1. Need card links ---
  var pillarSelect = document.getElementById('pillar');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  document.querySelectorAll('.need-card__link[data-pillar]').forEach(function (link) {
    link.addEventListener('click', function (e) {
      // Let ctrl/cmd/shift-click open a new tab or window as usual.
      if (!pillarSelect || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();

      pillarSelect.value = link.dataset.pillar;
      history.replaceState(null, '', link.href);

      document.getElementById('inquiry').scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      var firstName = document.getElementById('first_name');
      if (firstName && !firstName.value) firstName.focus({ preventScroll: true });
    });
  });

  // --- 2. Organization field follows "I'm reaching out as" ---
  var orgField = document.getElementById('org-field');
  var orgInput = document.getElementById('organization_name');
  var orgLabel = orgField && orgField.querySelector('label[for="organization_name"]');
  if (!orgField || !orgInput || !orgLabel) return;

  function updateOrgField() {
    var checked = form.querySelector('input[name="type"]:checked');
    var type = checked ? checked.value : '';
    var required = type !== '' && type !== 'individual';

    orgField.hidden = !required; // hidden until a non-individual type is picked
    orgInput.required = required; // a hidden required field would silently block submitting

    orgLabel.textContent = type === 'university' ? 'University name' : 'Organization name';
    if (required) {
      var star = document.createElement('span');
      star.className = 'field__required';
      star.setAttribute('aria-hidden', 'true');
      star.textContent = ' *';
      orgLabel.appendChild(star);
    }
  }

  form.querySelectorAll('input[name="type"]').forEach(function (radio) {
    radio.addEventListener('change', updateOrgField);
  });
  updateOrgField();
})();
