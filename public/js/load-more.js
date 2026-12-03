/**
 * FILE: public/js/load-more.js  (runs in the BROWSER)
 *
 * PURPOSE: "Load more businesses" on /transparency. The server renders every business card (at most 8);
 *          cards after the first few carry data-more. This hides them and shows the button; clicking it
 *          shows them, hides the button and moves focus to the first newly shown card.
 *          Without JavaScript the button stays hidden and every card shows.
 *
 * USED BY: views/public/info/transparency.ejs (controllers/info.controller.js sets how many show first)
 */

(function () {
  var button = document.querySelector('[data-load-more]');
  if (!button) return;
  var extra = document.querySelectorAll('[data-more]');
  if (!extra.length) return;

  extra.forEach(function (el) { el.hidden = true; });
  button.hidden = false;

  button.addEventListener('click', function () {
    extra.forEach(function (el) { el.hidden = false; });
    button.parentElement.hidden = true;
    extra[0].focus({ preventScroll: false });
  });
})();
