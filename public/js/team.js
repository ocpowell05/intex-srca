/**
 * FILE: public/js/team.js  (runs in the BROWSER)
 *
 * PURPOSE: Team access credentials page: [data-copy="#selector"] buttons copy that element's text
 *          (a temporary password or the welcome message). Buttons stay hidden without JavaScript or
 *          clipboard access; the text can still be selected by hand.
 */

(function team() {
  if (!navigator.clipboard) return;
  const status = document.querySelector('[data-copy-status]');

  document.querySelectorAll('[data-copy]').forEach((button) => {
    const target = document.querySelector(button.dataset.copy);
    if (!target) return;
    const label = button.lastChild.textContent;
    button.hidden = false;

    button.addEventListener('click', async () => {
      const text = 'value' in target ? target.value : target.textContent.trim();
      try {
        await navigator.clipboard.writeText(text);
        button.lastChild.textContent = 'Copied';
        if (status) status.textContent = 'Copied to the clipboard.';
        setTimeout(() => { button.lastChild.textContent = label; }, 2000);
      } catch {
        if (status) status.textContent = 'Couldn’t copy. Select the text and copy it instead.';
      }
    });
  });
}());
