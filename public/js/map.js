/**
 * FILE: public/js/map.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 2 — Leaflet map of project pins next to the project list on the home page, with
 *          pillar filters and paging: whole cards only, then "Showing N of M" with Show more / Show all.
 * DATA: reads the inline <script id="project-data" type="application/json"> that
 *       views/public/home/index.ejs renders ({ id, name, pillar, lat, lng } per project).
 *       A separate full-page map (GET /map, /map/data.json) is planned, not built.
 */

(function () {
  var dataEl = document.getElementById('project-data');
  var mapEl = document.getElementById('project-map');
  var listEl = document.getElementById('project-list');
  if (!dataEl || !mapEl || !listEl) return;

  var projects = JSON.parse(dataEl.textContent);
  var buttons = Array.prototype.slice.call(listEl.querySelectorAll('[data-project-id]'));
  var filtersEl = document.getElementById('project-filters');
  var emptyEl = document.getElementById('project-empty');
  var filter = 'all';
  var selectedId = null;
  var map = null;
  var markers = {};

  // Paging at every width, so no card is ever cut off. Beside the map (desktop) the page holds as
  // many cards as fit next to the 460px map; stacked under it (below the 1024px breakpoint in
  // styles.css) it holds 5, so the rest of the page stays reachable.
  var stacked = window.matchMedia('(max-width: 1023.98px)');
  function pageSize() { return stacked.matches ? 5 : 3; }
  var visibleCount = pageSize();
  var items = Array.prototype.slice.call(listEl.querySelectorAll('li[data-pillar]'));
  var moreEl = document.getElementById('project-more');
  var moreStatus = moreEl.querySelector('.project-more__status');
  var morePageBtn = moreEl.querySelector('[data-more="page"]');
  var moreAllBtn = moreEl.querySelector('[data-more="all"]');

  function buttonFor(id) {
    return listEl.querySelector('[data-project-id="' + id + '"]');
  }

  function matchingItems() {
    return items.filter(function (li) { return filter === 'all' || li.dataset.pillar === filter; });
  }

  // Single place that decides which list items are shown (filter + paging).
  function renderList() {
    var matching = matchingItems();
    var limit = visibleCount;
    items.forEach(function (li) { li.hidden = true; });
    matching.forEach(function (li, i) { li.hidden = i >= limit; });
    emptyEl.hidden = matching.length > 0;

    var shown = Math.min(limit, matching.length);
    var remaining = matching.length - shown;
    moreEl.hidden = remaining <= 0;
    if (remaining > 0) {
      moreStatus.textContent = 'Showing ' + shown + ' of ' + matching.length + ' projects';
      morePageBtn.textContent = 'Show ' + Math.min(pageSize(), remaining) + ' more';
      moreAllBtn.textContent = 'Show all ' + matching.length;
      moreAllBtn.hidden = remaining <= pageSize(); // "Show N more" already covers the rest
    }
  }

  function showMore(all) {
    var firstNew = Math.min(visibleCount, matchingItems().length);
    visibleCount = all ? Infinity : visibleCount + pageSize();
    renderList();
    // Keep keyboard and screen reader users in place: focus the first newly shown project.
    var target = matchingItems()[firstNew];
    if (target) target.querySelector('[data-project-id]').focus();
  }

  // Make sure a project chosen on the map is shown in the list, even if it was past the current page.
  function reveal(id) {
    var index = matchingItems().indexOf(buttonFor(id).parentElement);
    if (index >= visibleCount) {
      visibleCount = Math.ceil((index + 1) / pageSize()) * pageSize();
      renderList();
    }
  }

  function markerStyle(id, active) {
    // Marker color comes from the pillar's CSS variable on the matching list button.
    var color = getComputedStyle(buttonFor(id)).getPropertyValue('--pillar').trim();
    return { radius: active ? 11 : 8, color: '#ffffff', weight: 2, fillColor: color, fillOpacity: 1 };
  }

  function visibleProjects() {
    return projects.filter(function (p) { return filter === 'all' || p.pillar === filter; });
  }

  function fitVisible() {
    if (!map) return;
    var pts = visibleProjects().map(function (p) { return [p.lat, p.lng]; });
    if (pts.length === 1) map.setView(pts[0], 9);
    else if (pts.length > 1) map.fitBounds(pts, { padding: [40, 40], maxZoom: 9 });
  }

  function select(id) {
    selectedId = id;
    buttons.forEach(function (btn) {
      var active = Number(btn.dataset.projectId) === id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-expanded', String(active));
      btn.querySelector('.project-card__summary').hidden = !active;
    });
    if (!map) return;
    projects.forEach(function (p) {
      markers[p.id].setStyle(markerStyle(p.id, p.id === id));
    });
    var p = projects.find(function (proj) { return proj.id === id; });
    if (p) {
      markers[p.id].bringToFront();
      map.panTo([p.lat, p.lng]);
    }
  }

  function setFilter(key) {
    filter = key;
    select(null);
    filtersEl.querySelectorAll('[data-filter]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.filter === key));
    });
    visibleCount = pageSize();
    renderList();
    if (map) {
      projects.forEach(function (p) {
        var show = key === 'all' || p.pillar === key;
        if (show) markers[p.id].addTo(map);
        else markers[p.id].remove();
      });
      fitVisible();
    }
  }

  buttons.forEach(function (btn) {
    btn.addEventListener('click', function () { select(Number(btn.dataset.projectId)); });
  });

  morePageBtn.addEventListener('click', function () { showMore(false); });
  moreAllBtn.addEventListener('click', function () { showMore(true); });
  // Crossing the breakpoint (e.g. rotating a tablet) starts again from one page of the new size.
  stacked.addEventListener('change', function () { visibleCount = pageSize(); renderList(); });
  renderList();

  if (filtersEl) {
    filtersEl.hidden = false;
    filtersEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-filter]');
      if (btn) setFilter(btn.dataset.filter);
    });
  }

  mapEl.classList.remove('is-loading');
  if (!window.L) {
    var msg = document.createElement('p');
    msg.className = 'map-error';
    msg.textContent = 'The map couldn’t load. You can still browse projects in the list.';
    mapEl.appendChild(msg);
    return;
  }

  map = L.map(mapEl, { scrollWheelZoom: false }).setView([-9.2, 160.2], 7);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

  projects.forEach(function (p) {
    var m = L.circleMarker([p.lat, p.lng], markerStyle(p.id, false)).addTo(map);
    m.bindTooltip(p.name);
    m.on('click', function () {
      reveal(p.id);
      select(p.id);
      buttonFor(p.id).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    markers[p.id] = m;
  });
  fitVisible();
})();
