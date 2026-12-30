import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import raw from './generated/data.json';
import type { Activity, Catalogue, Venue } from './generated/catalogue';
import {
  defaults,
  diverse,
  distanceKm,
  listedSessions,
  matches,
  sessionLabel,
  timing,
  weeklyLabel,
} from './find';

const catalogue = raw as Catalogue;
const venues = new Map(catalogue.venues.map((venue) => [venue.id, venue]));
const sources = new Map(catalogue.sources.map((source) => [source.id, source]));
const labels: Record<string, string> = {
  active: 'Active play',
  culture: 'Culture & stories',
  nature: 'Nature',
  creative: 'Arts & crafts',
  music: 'Music',
  science: 'Science',
  social: 'Social',
  swimming: 'Swimming',
  sensory: 'Sensory play',
};
const symbols: Record<string, string> = {
  active: '🪁',
  culture: '📚',
  nature: '🌿',
  creative: '🎨',
  music: '🎵',
  science: '🔎',
  social: '🧸',
  swimming: '💦',
  sensory: '🫧',
};
const key = 'mini-reekie-filters-v1';
let filters = { ...defaults };
try {
  filters = { ...defaults, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
} catch {
  /* browser storage unavailable */
}
let exploring = false;
let shuffle = 0;
let position: { lat: number; lng: number } | null = null;
let nearRequested = false;
// Invalidate callbacks from cancelled requests, including when resetting filters.
let locationRequest = 0;
let map: L.Map | null = null;
let markers: L.LayerGroup | null = null;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fields = ['age', 'when', 'category', 'setting', 'budget', 'area'] as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function venueFor(activity: Activity): Venue | undefined {
  return activity.venue_id ? venues.get(activity.venue_id) : undefined;
}
function ageText(activity: Activity): string {
  if (activity.min_age_months == null && activity.max_age_months == null) return 'Age: check provider';
  const fmt = (months: number) =>
    months < 24 ? months + 'm' : (months / 12).toFixed(months % 12 ? 1 : 0) + 'y';
  return (
    (activity.min_age_months == null ? 'From birth / check' : fmt(activity.min_age_months)) +
    ' – ' +
    (activity.max_age_months == null ? 'check upper age' : fmt(activity.max_age_months))
  );
}
function makeCard(activity: Activity) {
  const venue = venueFor(activity);
  const card = el('article', '', 'activity-card');
  card.id = activity.id;
  const art = el('div', symbols[activity.category] ?? '✳', 'card-art ' + activity.category);
  const category = el('span', labels[activity.category], 'category');
  art.append(category);
  const body = el('div', '', 'card-body');
  const state =
    activity.visit_status === 'visited'
      ? '✓ Personally tried'
      : activity.visit_status === 'partly-visited'
        ? 'Partly tried'
        : 'Not personally reviewed';
  body.append(el('span', state, activity.visit_status === 'visited' ? 'reviewed' : 'unreviewed'));
  body.append(el('h3', activity.name), el('p', activity.description, 'description'));
  const meta = el('div', '', 'meta');
  meta.append(
    el('span', venue?.area ?? activity.organiser ?? 'Multiple locations'),
    el('span', ageText(activity)),
    el(
      'span',
      activity.price_from_gbp === 0
        ? 'Free'
        : activity.price_from_gbp != null
          ? 'From £' + activity.price_from_gbp
          : 'Price: check',
    ),
  );
  body.append(meta);
  const t = timing(activity, filters.when);
  const sessions = listedSessions(activity, filters.when);
  body.append(
    el(
      'p',
      activity.status_note ??
        (activity.booking === 'term'
          ? 'Term course — check enrolment and holiday breaks'
          : t === 'scheduled'
            ? activity.booking === 'session'
              ? 'Dated session listed — pre-book and check availability'
              : 'Dated session listed — check before travelling'
            : 'Check opening times / session availability'),
      'time-note',
    ),
  );
  if (sessions.length && activity.kind !== 'course' && activity.booking !== 'term') {
    const details = el('details');
    details.append(el('summary', sessionLabel(sessions[0]!) + (sessions.length > 1 ? ' · more times' : '')));
    for (const event of sessions) details.append(el('p', sessionLabel(event), 'time-note'));
    body.append(details);
  } else if (activity.weekly?.length) {
    for (const slot of activity.weekly) body.append(el('p', weeklyLabel(slot), 'time-note'));
  }
  if (activity.review?.comment) body.append(el('p', '“' + activity.review.comment + '”', 'review'));
  if (activity.review?.stars) body.append(el('p', '★'.repeat(activity.review.stars), 'stars'));
  const links = el('div', '', 'card-links');
  const source = sources.get(activity.sources[0] ?? '');
  if (source) {
    const a = el('a', 'Official details ↗');
    a.href = source.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    links.append(a);
  }
  if (venue?.address) {
    const a = el('a', 'Public transport ↗');
    a.href =
      'https://www.google.com/maps/dir/?api=1&destination=' +
      encodeURIComponent(venue.address) +
      '&travelmode=transit';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    links.append(a);
  }
  if (position && venue?.latitude != null && venue.longitude != null)
    body.append(
      el(
        'span',
        distanceKm(position, { lat: venue.latitude, lng: venue.longitude }).toFixed(1) +
          ' km straight-line distance',
      ),
    );
  body.append(links);
  card.append(art, body);
  return card;
}
function sync() {
  for (const field of fields) $(field as string).setAttribute('data-state', filters[field]);
  for (const field of fields) $<HTMLSelectElement>(field).value = filters[field];
  $<HTMLInputElement>('visited').checked = filters.visited;
  try {
    localStorage.setItem(key, JSON.stringify(filters));
  } catch {
    /* optional storage */
  }
}
function render() {
  sync();
  let items = catalogue.activities.filter(
    (a) => matches(a, venueFor(a), filters) && timing(a, filters.when) !== 'exclude',
  );
  const priority = (a: Activity) =>
    timing(a, filters.when) === 'scheduled' ? 0 : a.visit_status === 'visited' ? 1 : 2;
  items.sort((a, b) => priority(a) - priority(b));
  if (shuffle && !exploring) {
    const rotated = items.slice(shuffle % Math.max(items.length, 1));
    items = [...rotated, ...items.slice(0, shuffle % Math.max(items.length, 1))];
  }
  if (position) {
    const distance = (a: Activity) => {
      const v = venueFor(a);
      return v?.latitude != null && v.longitude != null && position
        ? distanceKm(position, { lat: v.latitude, lng: v.longitude })
        : Infinity;
    };
    items.sort((a, b) => distance(a) - distance(b));
  }
  const shown = exploring ? items : diverse(items, 6);
  $('results').replaceChildren(...shown.map(makeCard));
  $('status').textContent = items.length
    ? `${shown.length} of ${items.length} matching ideas. Check provider availability before setting off.`
    : 'No matching ideas. Try another date, area, or reset your filters.';
  if (position) $('status').textContent += ' Places with verified coordinates are sorted by distance.';
  else if (nearRequested) $('status').textContent += ' Finding your location…';
  $('results-title').textContent = exploring ? 'Explore all activities' : 'Ideas for your next wee adventure';
  $('results-intro').textContent = exploring
    ? 'Browse places, classes and dated events.'
    : 'Pick a filter, or let us surprise you.';
  $('map-section').hidden = !exploring;
  if (exploring) {
    if (!map) {
      map = L.map('map').setView([55.953, -3.16], 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 18,
      }).addTo(map);
      markers = L.layerGroup().addTo(map);
    }
    markers?.clearLayers();
    for (const a of items) {
      const v = venueFor(a);
      if (v?.latitude != null && v.longitude != null && markers) {
        const label = el('a', a.name);
        label.href = '#' + a.id;
        L.circleMarker([v.latitude, v.longitude], {
          radius: 8,
          fillColor: '#e76b4b',
          fillOpacity: 0.9,
          color: '#fff',
        })
          .bindPopup(label)
          .addTo(markers);
      }
    }
    map.invalidateSize();
  }
  document.querySelectorAll<HTMLButtonElement>('[data-quick]').forEach((b) => {
    const quick = b.dataset.quick;
    const selected =
      quick === filters.category ||
      (quick === 'indoor' && filters.setting === 'indoor') ||
      (quick === 'free' && filters.budget === '0');
    b.classList.toggle('selected', selected);
    b.setAttribute('aria-pressed', String(selected));
  });
  $('near').classList.toggle('selected', nearRequested);
  $('near').setAttribute('aria-pressed', String(nearRequested));
}
function view(mode: 'find' | 'explore' | 'about') {
  exploring = mode === 'explore';
  $('hero').hidden = mode !== 'find';
  $('workspace').hidden = mode === 'about';
  $('about').hidden = mode !== 'about';
  for (const id of ['find', 'explore', 'about']) $('nav-' + id).classList.toggle('active', id === mode);
  if (exploring) {
    filters.when = 'any';
    $('filter-panel').setAttribute('open', '');
  }
  if (mode !== 'about') render();
}
for (const area of [...new Set(catalogue.venues.map((v) => v.area))].sort()) {
  const option = el('option', area);
  option.value = area;
  $('area').append(option);
}
for (const field of fields)
  $<HTMLSelectElement>(field).addEventListener('change', (e) => {
    filters[field] = (e.target as HTMLSelectElement).value;
    shuffle = 0;
    render();
  });
$('visited').addEventListener('change', () => {
  filters.visited = $<HTMLInputElement>('visited').checked;
  render();
});
$('discover').addEventListener('click', () => {
  exploring = false;
  shuffle += 1;
  render();
  $('workspace').scrollIntoView({ behavior: 'smooth' });
});
$('shuffle').addEventListener('click', () => {
  shuffle += 3;
  render();
});
$('reset').addEventListener('click', () => {
  filters = { ...defaults };
  position = null;
  nearRequested = false;
  locationRequest += 1;
  shuffle = 0;
  render();
});
$('nav-find').addEventListener('click', () => view('find'));
$('nav-explore').addEventListener('click', () => view('explore'));
$('nav-about').addEventListener('click', () => view('about'));
document.querySelectorAll<HTMLButtonElement>('[data-quick]').forEach((b) =>
  b.addEventListener('click', () => {
    const q = b.dataset.quick;
    if (q === 'indoor') filters.setting = filters.setting === 'indoor' ? '' : 'indoor';
    else if (q === 'free') filters.budget = filters.budget === '0' ? '' : '0';
    else if (q === 'active' || q === 'music') filters.category = filters.category === q ? '' : q;
    render();
  }),
);
$('near').addEventListener('click', () => {
  if (nearRequested) {
    nearRequested = false;
    position = null;
    locationRequest += 1;
    render();
    return;
  }
  if (!navigator.geolocation) {
    render();
    $('status').textContent += ' Location unavailable. Choose an area instead.';
    return;
  }
  nearRequested = true;
  const request = ++locationRequest;
  render();
  navigator.geolocation.getCurrentPosition(
    (p) => {
      if (request !== locationRequest) return;
      position = { lat: p.coords.latitude, lng: p.coords.longitude };
      render();
    },
    () => {
      if (request !== locationRequest) return;
      nearRequested = false;
      render();
      $('status').textContent += ' Location unavailable. Choose an area instead.';
    },
    { timeout: 8000 },
  );
});
render();
