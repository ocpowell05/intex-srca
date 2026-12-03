/**
 * FILE: public/js/motion.js  (runs in the BROWSER)
 *
 * PURPOSE: Light motion on the public pages (styles.css section 8):
 *   - Header: adds .is-scrolled to .site-header once the page has scrolled (shadow, smaller logo).
 *   - Scroll reveal: section labels, titles, card grids, photos and the CTA fade up as they come into view.
 *   - Impact numbers on the home page count up to their value; the exact value is always in the page
 *     for screen readers (a visually-hidden copy), and the animated copy is aria-hidden.
 *   - Business progress bars on /transparency fill from the left.
 *
 *   Only elements that start BELOW the fold are hidden and animated, so nothing already on screen blinks.
 *   Without JavaScript, or with prefers-reduced-motion, everything shows in its final state.
 *
 * USED BY: views/partials/header.ejs (every public page). Admin, staff and field pages don't load it.
 */

(function () {
  var header = document.querySelector('.site-header');
  if (header) {
    var onScroll = function () { header.classList.toggle('is-scrolled', window.scrollY > 8); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  if (!('IntersectionObserver' in window)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var main = document.getElementById('main');
  if (!main) return;

  function belowFold(el) {
    return el.getBoundingClientRect().top > window.innerHeight;
  }

  // --- Scroll reveal ---
  // Single items, and lists whose children reveal one after another.
  var SINGLE = '.section .eyebrow, .section-title, .founders__figure, .how__figure, .team__figure, ' +
               '.values__heading, .cta, .cta__sun';
  var STAGGERED = '.card-grid > li, .stories > li, .values > div, .impact__item, .steps > li';
  var STEP = 0.08; // seconds between siblings
  var MAX_STEPS = 4;

  var targets = [];
  main.querySelectorAll(SINGLE).forEach(function (el) {
    if (el.closest('.hero, .page-hero')) return;
    if (belowFold(el)) targets.push(el);
  });
  main.querySelectorAll(STAGGERED).forEach(function (el) {
    if (!belowFold(el)) return;
    var index = Array.prototype.indexOf.call(el.parentElement.children, el);
    el.style.setProperty('--reveal-delay', Math.min(index, MAX_STEPS) * STEP + 's');
    targets.push(el);
  });

  // Once revealed, drop the hooks so the element's own transitions (e.g. hover) work as before.
  function settle(el) {
    var done = function () {
      el.removeAttribute('data-reveal');
      el.classList.remove('is-revealed');
      el.style.removeProperty('--reveal-delay');
    };
    el.addEventListener('transitionend', function handler(e) {
      if (e.target !== el || e.propertyName !== 'transform') return;
      el.removeEventListener('transitionend', handler);
      done();
    });
    setTimeout(done, 2500); // in case transitionend never fires (e.g. a hidden tab)
  }

  var revealer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      revealer.unobserve(entry.target);
      entry.target.classList.add('is-revealed');
      settle(entry.target);
    });
  }, { rootMargin: '0px 0px 15% 0px' });

  targets.forEach(function (el) {
    el.setAttribute('data-reveal', '');
    revealer.observe(el);
  });

  // --- Impact numbers: count up to the server's value ("1,234" or "SBD 12,345") ---
  var counters = [];
  main.querySelectorAll('.impact__count').forEach(function (el) {
    var match = /^(\D*)([\d,]+)(.*)$/.exec(el.textContent.trim());
    if (!match || !belowFold(el)) return;
    var target = Number(match[2].replace(/,/g, ''));
    if (!isFinite(target) || target === 0) return;
    counters.push({ el: el, prefix: match[1], suffix: match[3], target: target, final: el.textContent });
    el.textContent = match[1] + '0' + match[3];
  });

  function runCounter(c) {
    var duration = 1400;
    var start = null;
    function frame(now) {
      if (start === null) start = now;
      var t = Math.min((now - start) / duration, 1);
      var eased = 1 - Math.pow(1 - t, 3);
      if (t < 1) {
        c.el.textContent = c.prefix + Math.round(c.target * eased).toLocaleString('en-AU') + c.suffix;
        requestAnimationFrame(frame);
      } else {
        c.el.textContent = c.final; // always end on the exact text the server rendered
      }
    }
    requestAnimationFrame(frame);
  }

  if (counters.length) {
    var counterWatch = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        counterWatch.unobserve(entry.target);
        counters.forEach(function (c) { if (c.el === entry.target) runCounter(c); });
      });
    }, { threshold: 0.6 });
    counters.forEach(function (c) { counterWatch.observe(c.el); });
  }

  // --- Business progress bars ---
  var bars = Array.prototype.filter.call(main.querySelectorAll('.progress__bar[data-animate]'), belowFold);
  var notFilled = Array.prototype.filter.call(main.querySelectorAll('.progress__bar[data-animate]'), function (b) {
    return bars.indexOf(b) === -1;
  });
  notFilled.forEach(function (b) { b.classList.add('is-filled'); }); // already on screen: leave them full
  if (bars.length) {
    var barWatch = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        barWatch.unobserve(entry.target);
        entry.target.classList.add('is-filled');
      });
    }, { threshold: 0.9 });
    bars.forEach(function (b) { barWatch.observe(b); });
  }

  document.documentElement.classList.add('motion-ready');
})();
