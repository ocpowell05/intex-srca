/**
 * FILE: public/js/cookie-consent.js  (runs in the BROWSER)
 *
 * PURPOSE: Save the cookie banner choice without reloading the page. Without JS (or if the request
 *          fails), the banner's form posts normally and the server redirects back.
 * TALKS TO: POST /cookie-consent (middleware/cookieConsent.js)
 */
(function () {
  var banner = document.querySelector('[data-cookie-banner]');
  if (!banner) return;
  var form = banner.querySelector('form');

  form.addEventListener('submit', function (e) {
    var button = e.submitter;
    if (!button || !window.fetch) return; // let the normal form post handle it
    e.preventDefault();

    fetch(form.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'fetch' },
      body: new URLSearchParams({ choice: button.value }),
      credentials: 'same-origin',
    })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        banner.remove();
      })
      .catch(function () {
        // Fall back to a full page post. form.submit() skips the clicked button's value, so add it.
        var input = document.createElement('input');
        input.type = 'hidden';
        input.name = 'choice';
        input.value = button.value;
        form.appendChild(input);
        form.submit();
      });
  });
})();
