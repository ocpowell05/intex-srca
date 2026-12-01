/**
 * FILE: public/js/map.js  (runs in the BROWSER)
 *
 * PURPOSE: Page 2 — Render the Solomon Islands impact map (e.g., Leaflet) with project/business pins and popups (photo + details).
 * TALKS TO: GET /map/data.json (approved entries only)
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

  function buttonFor(id) {
    return listEl.querySelector('[data-project-id="' + id + '"]');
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
    var shown = 0;
    listEl.querySelectorAll('li[data-pillar]').forEach(function (li) {
      var show = key === 'all' || li.dataset.pillar === key;
      li.hidden = !show;
      if (show) shown++;
    });
    emptyEl.hidden = shown > 0;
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
    msg.textContent = "The map couldn't load. You can still browse projects in the list.";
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
      select(p.id);
      buttonFor(p.id).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    markers[p.id] = m;
  });
  fitVisible();
})();
