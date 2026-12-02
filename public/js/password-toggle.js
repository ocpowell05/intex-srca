/**
 * FILE: public/js/password-toggle.js  (runs in the BROWSER)
 *
 * PURPOSE: Show/Hide buttons for password fields rendered by views/partials/formField.ejs
 *          with `reveal: true`. Buttons start hidden so they never appear without this script.
 */

(function () {
  document.querySelectorAll('[data-reveal]').forEach(function (btn) {
    var input = document.getElementById(btn.dataset.reveal);
    if (!input) return;

    function setShown(shown) {
      input.type = shown ? 'text' : 'password';
      btn.textContent = shown ? 'Hide' : 'Show';
      btn.setAttribute('aria-label', shown ? 'Hide password' : 'Show password');
    }

    btn.hidden = false;
    btn.addEventListener('click', function () {
      setShown(input.type === 'password');
      input.focus();
    });

    // Hide it again on submit so the browser doesn't treat the password as ordinary text.
    if (input.form) input.form.addEventListener('submit', function () { setShown(false); });
  });
})();
