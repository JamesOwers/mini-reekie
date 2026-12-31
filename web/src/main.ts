import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import { openingWeek } from './hours';
import raw from './generated/data.json';
import type { Activity, Catalogue, Venue } from './generated/catalogue';
import {
  ageText,
  defaults,
  distanceKm,
  listedSessions,
  matches,
  matchesSearch,
  recommendationBatchSize,
  recommendationOrder,
  recommendedAge,
  sessionLabel,
  timing,
  weeklyLabel,
} from './find';

const catalogue = raw as Catalogue;
const venues = new Map(catalogue.venues.map((venue) => [venue.id, venue]));
const groupNames = new Map(catalogue.groups?.map((group) => [group.id, group.name]));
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
  swimming: '🏊',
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
let mapSearch = '';
let shuffle = 0;
let nearShuffle = 0;
let position: { lat: number; lng: number } | null = null;
let nearRequested = false;
let mapPosition: { lat: number; lng: number } | null = null;
let mapLocationRequested = false;
let mapLocationRequest = 0;
// Invalidate callbacks from cancelled requests, including when resetting filters.
let locationRequest = 0;
let map: L.Map | null = null;
let markers: L.LayerGroup | null = null;
let locationMarker: L.CircleMarker | null = null;
let centredPosition: { lat: number; lng: number } | null = null;
let resultItems: Activity[] = [];
let shownCount = 0;
let scrollObserver: IntersectionObserver | null = null;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fields = ['age', 'when', 'category', 'setting', 'budget', 'area'] as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

const mapTypes = [
  ['🌳', 'Parks and playgrounds'],
  [symbols.swimming, 'Swimming'],
  ['🧸', 'Soft play'],
  ['📍', 'Other venues'],
  ['🎓', 'Classes and courses'],
  ['📅', 'Events and drop-ins'],
] as const;

function mapType(activity: Activity) {
  if (activity.category === 'swimming') return mapTypes[1];
  if (activity.kind === 'course') return mapTypes[4];
  if (activity.kind !== 'place') return mapTypes[5];
  const description = activity.name + ' ' + activity.description;
  if (/soft[- ]play/i.test(description)) return mapTypes[2];
  if (/playground|\\bpark\\b/i.test(description)) return mapTypes[0];
  return mapTypes[3];
}

let mapItems: Activity[] = [];
function drawMapMarkers() {
  if (!map || !markers || !exploring) return;
  markers.clearLayers();
  const currentMap = map;
  const groups: { lat: number; lon: number; point: L.Point; items: Activity[] }[] = [];
  for (const activity of mapItems) {
    const venue = venueFor(activity);
    if (venue?.latitude == null || venue.longitude == null) continue;
    const point = currentMap.project([venue.latitude, venue.longitude]);
    const group = groups.find((candidate) => candidate.point.distanceTo(point) < 44);
    if (group) group.items.push(activity);
    else groups.push({ lat: venue.latitude, lon: venue.longitude, point, items: [activity] });
  }
  for (const group of groups) {
    const types = [...new Set(group.items.map((activity) => mapType(activity)[0]))];
    const text = group.items.length === 1 ? types[0] : String(group.items.length);
    const title = group.items.length === 1 ? group.items[0].name : group.items.length + ' activities';
    const popup = el('div');
    for (const activity of group.items) {
      const label = el('a', mapType(activity)[0] + ' ' + activity.name);
      label.href = '#' + activity.id;
      label.addEventListener('click', (event) => {
        event.preventDefault();
        const card = document.getElementById(activity.id);
        card?.querySelector<HTMLButtonElement>('.card-toggle[aria-expanded="false"]')?.click();
        card?.scrollIntoView({ block: 'start' });
      });
      const line = el('div');
      line.append(label);
      popup.append(line);
    }
    if (group.items.length > 1 && currentMap.getZoom() < 18) {
      const zoom = el('button', 'Zoom in', 'secondary');
      zoom.type = 'button';
      zoom.addEventListener('click', () => {
        currentMap.setView([group.lat, group.lon], Math.min(18, currentMap.getZoom() + 2));
      });
      popup.append(zoom);
    }
    L.marker([group.lat, group.lon], {
      title,
      alt: title,
      icon: L.divIcon({
        className: 'activity-map-marker',
        html: text,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        popupAnchor: [0, -18],
      }),
    })
      .bindPopup(popup)
      .addTo(markers);
  }
}

type ViewMode = 'find' | 'explore' | 'about';
let currentView: ViewMode = 'find';
let restoringUrl = false;

function searchUrl(activityId?: string) {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set('view', activityId ? 'explore' : currentView);
  if (activityId) {
    url.searchParams.set('activity', activityId);
  } else {
    for (const field of fields) url.searchParams.set(field, filters[field]);
    url.searchParams.set('visited', String(filters.visited));
    if (exploring && mapSearch) url.searchParams.set('q', mapSearch);
  }
  return url;
}

function recordUrl() {
  if (restoringUrl) return;
  const url = searchUrl();
  if (url.href !== window.location.href) history.pushState(null, '', url);
}

async function copyLink(url: URL, button: HTMLButtonElement) {
  try {
    await navigator.clipboard.writeText(url.href);
    button.textContent = 'Link copied';
  } catch {
    window.prompt('Copy this link', url.href);
  }
}

function restoreUrl() {
  position = null;
  nearRequested = false;
  locationRequest += 1;
  mapPosition = null;
  mapLocationRequested = false;
  mapLocationRequest += 1;
  const params = new URLSearchParams(window.location.search);
  const explicit =
    params.has('view') ||
    params.has('activity') ||
    fields.some((field) => params.has(field)) ||
    params.has('q') ||
    params.has('visited');
  const activityId = params.get('activity');
  if (explicit || window.location.search) {
    filters = { ...defaults };
    for (const field of fields) {
      const value = params.get(field);
      if (
        value !== null &&
        Array.from($<HTMLSelectElement>(field).options).some((option) => option.value === value)
      ) {
        filters[field] = value;
      }
    }
    filters.visited = params.get('visited') === 'true';
    mapSearch = params.get('q') ?? '';
  }
  if (activityId) {
    filters = { ...defaults, when: 'any' };
    mapSearch = '';
  }
  $<HTMLInputElement>('map-search').value = mapSearch;
  restoringUrl = true;
  const mode = params.get('view');
  view(activityId || mode === 'explore' ? 'explore' : mode === 'about' ? 'about' : 'find');
  if (activityId) {
    const card = document.getElementById(activityId);
    if (card?.classList.contains('activity-card')) {
      card.querySelector<HTMLButtonElement>('.card-toggle[aria-expanded="false"]')?.click();
      card.scrollIntoView({ block: 'start' });
    } else {
      $('status').textContent = 'This activity link is no longer available. Browse other ideas below.';
    }
  }
  restoringUrl = false;
}

function venueFor(activity: Activity): Venue | undefined {
  return activity.venue_id ? venues.get(activity.venue_id) : undefined;
}
function ageSummary(activity: Activity): string {
  const band = recommendedAge(activity);
  if (activity.practical_age) return 'Mini Reekie recommends ' + ageText(activity.practical_age);
  if (activity.provider_age) return 'Provider suggests ' + ageText(activity.provider_age);
  if (band) return 'Age ' + ageText(band) + ' (unverified)';
  return activity.admission_age ? 'Suitability unknown' : 'Age: check provider';
}
function showHours(parent: HTMLElement, heading: string, rules: Venue['opening_hours']) {
  if (!rules?.length) {
    parent.append(el('p', heading + ' unknown. Check with the provider.', 'time-note'));
    return;
  }
  const section = el('section', '', 'opening-hours');
  section.append(el('h4', heading + ' · Edinburgh time'));
  const week = openingWeek(rules);
  const list = el('dl');
  for (const day of week) {
    list.append(el('dt', day.label), el('dd', day.hours));
  }
  section.append(list);
  const references = new Map<
    string,
    { source: NonNullable<ReturnType<typeof sources.get>>; labels: Set<string> }
  >();
  for (const id of new Set(week.map((day) => day.source))) {
    const source = id && sources.get(id);
    if (!source) continue;
    const reference = references.get(source.url) ?? { source, labels: new Set<string>() };
    for (const rule of rules.filter((item) => item.source === id)) {
      reference.labels.add(rule.valid_from ? 'Exceptions' : 'Regular hours');
    }
    if (source.reviewed > reference.source.reviewed) reference.source = source;
    references.set(source.url, reference);
  }
  for (const { source, labels } of references.values()) {
    const link = el(
      'a',
      [...labels].join(' & ') + ' · ' + new URL(source.url).hostname.replace(/^www\./, ''),
    );
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const note = el('p', '', 'time-note');
    note.append(link, ' · checked ' + source.reviewed);
    section.append(note);
  }
  parent.append(section);
}
function makeCard(activity: Activity, featured = false) {
  const venue = venueFor(activity);
  const provider = groupNames.get(activity.provider_id ?? '');
  const card = el('article', '', 'activity-card');
  card.id = activity.id;
  if (featured) card.classList.add('featured-card');
  const title = el('h3', activity.name);
  title.id = activity.id + '-title';
  card.setAttribute('aria-labelledby', title.id);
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
  if (featured) body.append(el('span', 'Featured idea', 'featured-label'), title);
  body.append(el('span', state, activity.visit_status === 'visited' ? 'reviewed' : 'unreviewed'));
  if (!featured) body.append(title);
  body.append(el('p', activity.description, 'description'));
  const meta = el('div', '', 'meta');
  meta.append(
    el('span', venue?.area ?? provider ?? 'Multiple locations'),
    el('span', ageSummary(activity)),
    el(
      'span',
      activity.price_from_gbp === 0
        ? 'Free'
        : activity.price_from_gbp != null
          ? 'From £' + activity.price_from_gbp
          : 'Price: check',
    ),
  );
  if (activity.admission_age) meta.append(el('span', 'Admission: ' + ageText(activity.admission_age)));
  body.append(meta);
  const expanded = el('div', '', 'card-details');
  expanded.id = activity.id + '-details';
  expanded.hidden = true;
  const toggle = el('button', 'More details', 'secondary card-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-controls', expanded.id);
  toggle.setAttribute('aria-expanded', 'false');
  const setExpanded = (open: boolean) => {
    expanded.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Less detail' : 'More details';
  };
  toggle.addEventListener('click', () => setExpanded(expanded.hidden));
  card.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a, button, summary, details')) return;
    if (window.getSelection()?.toString()) return;
    setExpanded(expanded.hidden);
  });
  const practical = activity.practical_age;
  if (practical) {
    expanded.append(el('p', 'Mini Reekie recommends ' + ageText(practical) + '. ' + practical.note));
  }
  if (activity.provider_age) {
    expanded.append(el('p', 'Provider guidance: ' + ageText(activity.provider_age)));
  }
  if (activity.admission_age) {
    expanded.append(el('p', 'Admission requirement: ' + ageText(activity.admission_age)));
  }
  if (venue)
    expanded.append(
      el('p', [venue.name === activity.name ? '' : venue.name, venue.address].filter(Boolean).join(' · ')),
    );
  if (provider) expanded.append(el('p', 'Organiser: ' + provider));
  if (activity.opening_hours?.length) {
    showHours(expanded, activity.hours_label ?? 'Activity hours', activity.opening_hours);
  }
  showHours(expanded, 'Venue hours', venue?.opening_hours);
  if (activity.kind !== 'place') {
    expanded.append(el('p', 'Check session times separately from venue hours.', 'time-note'));
  }
  const booking = {
    'drop-in': 'Drop-in',
    session: 'Session booking',
    term: 'Term enrolment',
    unknown: 'Check provider',
  };
  expanded.append(el('p', 'Booking: ' + booking[activity.booking ?? 'unknown']));
  const t = timing(activity, filters.when);
  const sessions = listedSessions(activity, filters.when);
  expanded.append(
    el(
      'p',
      activity.status_note ??
        (activity.booking === 'term'
          ? 'Term course — check enrolment and holiday breaks'
          : t === 'scheduled'
            ? activity.booking === 'session'
              ? 'Dated session listed — pre-book and check availability'
              : 'Dated session listed — check before travelling'
            : 'Check with the provider before travelling'),
      'time-note',
    ),
  );
  if (sessions.length && activity.kind !== 'course' && activity.booking !== 'term') {
    const details = el('details');
    details.append(el('summary', sessionLabel(sessions[0]!) + (sessions.length > 1 ? ' · more times' : '')));
    for (const event of sessions) details.append(el('p', sessionLabel(event), 'time-note'));
    expanded.append(details);
  } else if (activity.weekly?.length) {
    for (const slot of activity.weekly) expanded.append(el('p', weeklyLabel(slot), 'time-note'));
  }
  if (activity.review?.comment) expanded.append(el('p', '“' + activity.review.comment + '”', 'review'));
  if (activity.review?.stars) expanded.append(el('p', '★'.repeat(activity.review.stars), 'stars'));
  const links = el('div', '', 'card-links');
  const hours = [...(activity.opening_hours ?? []), ...(venue?.opening_hours ?? [])];
  const linkedUrls = new Set<string>();
  const shownEvidence = new Set([activity.description.trim()]);
  for (const id of new Set([...activity.sources, ...(venue?.sources ?? [])])) {
    if (hours.some((rule) => rule.source === id) && id !== activity.sources[0]) continue;
    const source = sources.get(id);
    if (!source) continue;
    // Location-only evidence remains in the catalogue, not in family-facing cards.
    if (id.endsWith('-location')) continue;
    if (!linkedUrls.has(source.url)) {
      const a = el('a', 'Source: ' + new URL(source.url).hostname + ' ↗');
      a.href = source.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      links.append(a);
      linkedUrls.add(source.url);
    }
    const evidence = source.evidence.trim();
    if (!shownEvidence.has(evidence)) {
      expanded.append(el('p', evidence + ' (checked ' + source.reviewed + ')', 'time-note'));
      shownEvidence.add(evidence);
    }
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
  expanded.append(links);
  const share = el('button', 'Copy activity link', 'secondary');
  share.type = 'button';
  share.addEventListener('click', () => void copyLink(searchUrl(activity.id), share));
  expanded.append(share);
  body.append(toggle, expanded);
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
function distanceTo(activity: Activity): number {
  const venue = venueFor(activity);
  return position && venue?.latitude != null && venue.longitude != null
    ? distanceKm(position, { lat: venue.latitude, lng: venue.longitude })
    : Infinity;
}

function updateResultsStatus() {
  $('status').textContent = resultItems.length
    ? `${shownCount} of ${resultItems.length} matching ideas. Check provider availability before setting off.`
    : 'No matching ideas. Try another search, date, area, or reset your filters.';
  if (position && resultItems.length) {
    const knownLocations = resultItems.filter((activity) => Number.isFinite(distanceTo(activity))).length;
    if (!knownLocations) {
      $('status').textContent += ' None of these matches has verified coordinates.';
    } else if (exploring) {
      $('status').textContent += ' Places with verified coordinates are sorted by distance.';
    } else if (knownLocations === 1) {
      $('status').textContent +=
        ' Only one match has verified coordinates. Turn off Near me to shuffle other ideas.';
    } else {
      $('status').textContent += ' Featured from nearby matches; other mapped places are sorted by distance.';
    }
  } else if (nearRequested && !position) $('status').textContent += ' Finding your location…';
}

function syncLoadMore() {
  scrollObserver?.disconnect();
  scrollObserver = null;
  const canLoad = !exploring && shownCount < resultItems.length && !$('workspace').hidden;
  $('more-results').hidden = !canLoad;
  $('end-results').hidden =
    exploring || shownCount < resultItems.length || resultItems.length <= recommendationBatchSize;
  const button = $<HTMLButtonElement>('load-more');
  if (canLoad && typeof IntersectionObserver === 'function') {
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          scrollObserver === observer &&
          entries.some((entry) => entry.isIntersecting) &&
          document.activeElement !== button
        ) {
          appendMore(false);
        }
      },
      { rootMargin: '0px 0px 200px 0px' },
    );
    scrollObserver = observer;
    observer.observe(button);
  }
}

function appendMore(moveFocus: boolean) {
  if (exploring || $('workspace').hidden || shownCount >= resultItems.length) return;
  const cards = resultItems
    .slice(shownCount, shownCount + recommendationBatchSize)
    .map((activity) => makeCard(activity));
  $('results').append(...cards);
  shownCount += cards.length;
  updateResultsStatus();
  // Automatic loading must not steal focus. An explicit activation should
  // place keyboard users at the start of the newly inserted cards.
  if (moveFocus && cards[0]) {
    cards[0].tabIndex = -1;
    cards[0].focus();
  }
  syncLoadMore();
}

function render() {
  sync();
  recordUrl();
  const items = catalogue.activities.filter(
    (a) =>
      matches(a, venueFor(a), filters) &&
      (!exploring || matchesSearch(a, venueFor(a), mapSearch, groupNames)) &&
      timing(a, filters.when) !== 'exclude',
  );
  const priority = (a: Activity) =>
    timing(a, filters.when) === 'scheduled' ? 0 : a.visit_status === 'visited' ? 1 : 2;
  items.sort((a, b) => priority(a) - priority(b));
  if (exploring && position) items.sort((a, b) => distanceTo(a) - distanceTo(b));
  resultItems = exploring
    ? items
    : recommendationOrder(items, position ? nearShuffle : shuffle, position ? distanceTo : undefined);
  shownCount = exploring ? resultItems.length : Math.min(resultItems.length, recommendationBatchSize);
  $('results').replaceChildren(
    ...resultItems
      .slice(0, shownCount)
      .map((activity, index) => makeCard(activity, !exploring && index === 0)),
  );
  updateResultsStatus();
  syncLoadMore();
  $('results-title').textContent = exploring
    ? 'Explore all activities'
    : 'Finding things for wee rascals to do in Edinburgh.';
  $('results-intro').hidden = !exploring;
  $('shuffle').hidden = exploring;
  $<HTMLButtonElement>('shuffle').disabled =
    resultItems.length < 2 ||
    (position !== null &&
      resultItems.filter((activity) => Number.isFinite(distanceTo(activity))).length === 1);
  $('map-section').hidden = !exploring;
  if (!mapPosition) {
    locationMarker?.remove();
    locationMarker = null;
    centredPosition = null;
  }
  if (exploring) {
    if (!map) {
      map = L.map('map', { inertia: true, zoomSnap: 0.25 }).setView([55.953, -3.16], 12);
      enableMobileMapGestures(map);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 18,
      }).addTo(map);
      markers = L.layerGroup().addTo(map);
      map.on('zoomend', drawMapMarkers);
      const legend = el('div', '', 'activity-map-legend');
      for (const [symbol, label] of mapTypes) legend.append(el('span', symbol + ' ' + label));
      $('map').before(legend);
    }
    mapItems = items;
    drawMapMarkers();
    map.invalidateSize();
    if (mapPosition && centredPosition !== mapPosition) {
      locationMarker?.remove();
      locationMarker = L.circleMarker([mapPosition.lat, mapPosition.lng], {
        radius: 9,
        color: '#fff',
        weight: 3,
        fillColor: '#2563eb',
        fillOpacity: 1,
        className: 'visitor-location',
      })
        .bindTooltip('Your location')
        .addTo(map);
      map.setView([mapPosition.lat, mapPosition.lng], Math.max(map.getZoom(), 14));
      centredPosition = mapPosition;
    }
    locationMarker?.bringToFront();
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
  $('location-legend').hidden = !mapPosition;
  $('show-location').setAttribute('aria-pressed', String(mapLocationRequested));
  $('show-location').textContent = mapLocationRequested ? 'Hide my location' : 'Show my location';
  $('near').classList.toggle('selected', nearRequested);
  $('near').setAttribute('aria-pressed', String(nearRequested));
}

// Keep Leaflet's native pan, pinch and desktop double-click handlers. Only
// intercept the second touch of a nearby, quick double tap.
function enableMobileMapGestures(target: L.Map): void {
  const container = target.getContainer();
  const tapDelay = 300;
  const tapSlop = 24;
  const pixelsPerZoom = 100;
  let first: { point: L.Point; time: number } | null = null;
  let start: L.Point | null = null;
  let moved = false;
  let second: { point: L.Point; zoom: number; anchor: L.LatLng } | null = null;
  let pair: { points: L.Point[]; time: number } | null = null;
  const point = (touch: Touch) =>
    L.point(
      touch.clientX - container.getBoundingClientRect().left - container.clientLeft,
      touch.clientY - container.getBoundingClientRect().top - container.clientTop,
    );
  const interactive = (event: TouchEvent) =>
    event.target instanceof Element &&
    Boolean(event.target.closest('.leaflet-control, .leaflet-marker-icon, .leaflet-popup'));
  const consume = (event: TouchEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  container.addEventListener(
    'touchstart',
    (event) => {
      if (interactive(event)) {
        first = null;
        return;
      }
      if (event.touches.length === 2 && !second) {
        pair = { points: Array.from(event.touches, point), time: performance.now() };
        first = null;
        start = null;
        return;
      }
      if (event.touches.length !== 1) {
        pair = null;
        return;
      }
      start = point(event.touches[0]);
      moved = false;
      if (first && performance.now() - first.time <= tapDelay && start.distanceTo(first.point) <= tapSlop) {
        second = { point: start, zoom: target.getZoom(), anchor: target.containerPointToLatLng(start) };
        first = null;
        consume(event);
      } else {
        first = null;
      }
    },
    { capture: true, passive: false },
  );
  container.addEventListener(
    'touchmove',
    (event) => {
      if (
        pair &&
        (event.touches.length !== 2 ||
          Array.from(event.touches, point).some((p, i) => p.distanceTo(pair!.points[i]) > 10))
      ) {
        pair = null;
      }
      if (!start || event.touches.length !== 1) return;
      const current = point(event.touches[0]);
      if (current.distanceTo(start) > 8) moved = true;
      if (!second) return;
      consume(event);
      if (moved) {
        const zoom = second.zoom + (current.y - second.point.y) / pixelsPerZoom;
        target.setZoomAround(second.anchor, zoom, { animate: false });
      }
    },
    { capture: true, passive: false },
  );
  container.addEventListener(
    'touchend',
    (event) => {
      if (second) {
        consume(event);
        if (event.touches.length === 0) {
          if (!moved) target.setZoomAround(second.anchor, second.zoom + 1);
          second = null;
          start = null;
        }
        return;
      }
      if (pair) {
        if (performance.now() - pair.time > tapDelay) pair = null;
        if (event.touches.length === 0 && pair) {
          const centre = pair.points[0].add(pair.points[1]).divideBy(2);
          pair = null;
          // Let Leaflet finish its native touch-zoom cleanup first.
          queueMicrotask(() => target.setZoomAround(centre, target.getZoom() - 1));
        }
        return;
      }
      if (start && !moved && event.touches.length === 0) {
        first = { point: start, time: performance.now() };
      }
      start = null;
    },
    { capture: true, passive: false },
  );
  container.addEventListener('touchcancel', () => {
    first = null;
    start = null;
    second = null;
    pair = null;
  });
}

function view(mode: ViewMode) {
  currentView = mode;
  exploring = mode === 'explore';
  $('workspace').hidden = mode === 'about';
  $('about').hidden = mode !== 'about';
  for (const id of ['find', 'explore', 'about']) $('nav-' + id).classList.toggle('active', id === mode);
  if (exploring && !restoringUrl) {
    filters.when = 'any';
  }
  if (mode !== 'about') render();
  else {
    recordUrl();
    scrollObserver?.disconnect();
    scrollObserver = null;
  }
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
    nearShuffle = 0;
    render();
  });
$('visited').addEventListener('change', () => {
  filters.visited = $<HTMLInputElement>('visited').checked;
  render();
});
$('shuffle').addEventListener('click', () => {
  if (position) nearShuffle += 1;
  else shuffle += 1;
  render();
});
$('load-more').addEventListener('click', () => appendMore(true));
const searchInput = $<HTMLInputElement>('map-search');
searchInput.addEventListener('input', () => {
  mapSearch = searchInput.value;
  render();
});
$('clear-map-search').addEventListener('click', () => {
  mapSearch = '';
  searchInput.value = '';
  render();
  searchInput.focus();
});
$('reset').addEventListener('click', () => {
  mapSearch = '';
  searchInput.value = '';
  filters = { ...defaults };
  position = null;
  nearRequested = false;
  locationRequest += 1;
  shuffle = 0;
  nearShuffle = 0;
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
  nearShuffle = 0;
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
$('show-location').addEventListener('click', () => {
  if (mapLocationRequested) {
    mapLocationRequested = false;
    mapPosition = null;
    mapLocationRequest += 1;
    $('location-message').textContent = '';
    render();
    return;
  }
  if (!navigator.geolocation) {
    $('location-message').textContent = 'Location unavailable.';
    return;
  }
  mapLocationRequested = true;
  const request = ++mapLocationRequest;
  $('location-message').textContent = 'Finding your location…';
  render();
  navigator.geolocation.getCurrentPosition(
    (p) => {
      if (request !== mapLocationRequest) return;
      mapPosition = { lat: p.coords.latitude, lng: p.coords.longitude };
      $('location-message').textContent = '';
      render();
    },
    () => {
      if (request !== mapLocationRequest) return;
      mapLocationRequested = false;
      $('location-message').textContent = 'Location unavailable.';
      render();
    },
    { timeout: 8000 },
  );
});
$<HTMLDetailsElement>('filter-panel').open = !window.matchMedia('(max-width: 520px)').matches;
const shareSearch = $<HTMLButtonElement>('share-search');
shareSearch.addEventListener('click', () => void copyLink(searchUrl(), shareSearch));
window.addEventListener('popstate', restoreUrl);
restoreUrl();
if (!window.location.search) history.replaceState(null, '', searchUrl());
