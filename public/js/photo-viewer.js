/**
 * FILE: public/js/photo-viewer.js  (runs in the BROWSER)
 *
 * PURPOSE: Shows a photo full size over the page instead of opening it in a new tab.
 *          Any link with [data-photo-viewer] (href = the image) opens the viewer; its data-caption
 *          is shown underneath. Close with the X button, Escape, or a click on the dark area.
 *          Without JavaScript the links still open the image in a new tab.
 * USED BY: views/admin/projects/detail.ejs
 */

(function () {
  var links = document.querySelectorAll('a[data-photo-viewer]');
  if (!links.length || typeof HTMLDialogElement !== 'function') return;

  var dialog = document.createElement('dialog');
  dialog.className = 'photo-viewer';
  dialog.setAttribute('aria-label', 'Photo');
  dialog.innerHTML =
    '<button type="button" class="photo-viewer__close" aria-label="Close photo">' +
      '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>' +
    '</button>' +
    '<figure class="photo-viewer__figure"><img alt=""><figcaption></figcaption></figure>';
  document.body.appendChild(dialog);

  var img = dialog.querySelector('img');
  var caption = dialog.querySelector('figcaption');
  var opener = null;

  links.forEach(function (link) {
    link.addEventListener('click', function (e) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new tab still works
      e.preventDefault();
      opener = link;
      var thumb = link.querySelector('img');
      img.src = link.href;
      img.alt = thumb ? thumb.alt : '';
      caption.textContent = link.dataset.caption || '';
      caption.hidden = !caption.textContent;
      dialog.showModal();
    });
  });

  dialog.querySelector('.photo-viewer__close').addEventListener('click', function () { dialog.close(); });
  // A click outside the photo lands on the dialog itself (its backdrop area).
  dialog.addEventListener('click', function (e) {
    if (e.target === dialog || e.target.classList.contains('photo-viewer__figure')) dialog.close();
  });
  dialog.addEventListener('close', function () {
    img.removeAttribute('src');
    if (opener) opener.focus();
  });
})();
