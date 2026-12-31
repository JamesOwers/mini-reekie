import type { Activity, Venue } from './generated/catalogue';

export interface Filters {
  age: string;
  when: string;
  category: string;
  setting: string;
  budget: string;
  area: string;
  visited: boolean;
}

export const defaults: Filters = {
  age: '',
  when: 'today',
  category: '',
  setting: '',
  budget: '',
  area: '',
  visited: false,
};

export function matchesSearch(
  activity: Activity,
  venue: Venue | undefined,
  query: string,
  groupNames?: ReadonlyMap<string, string>,
): boolean {
  const searchable = [
    activity.name,
    venue?.name,
    venue?.area,
    venue?.address,
    groupNames?.get(activity.provider_id ?? ''),
    groupNames?.get(activity.programme_id ?? ''),
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('en-GB');
  return query
    .trim()
    .toLocaleLowerCase('en-GB')
    .split(/\s+/)
    .every((word) => searchable.includes(word));
}

type AgeBand = { min_months?: number | null; max_months?: number | null };

export function recommendedAge(activity: Activity): AgeBand | undefined {
  if (activity.practical_age) return activity.practical_age;
  if (activity.provider_age) return activity.provider_age;
  if (activity.min_age_months == null && activity.max_age_months == null) return;
  return { min_months: activity.min_age_months, max_months: activity.max_age_months };
}

function includesAge(band: AgeBand | null | undefined, months: number): boolean {
  return months >= (band?.min_months ?? 0) && months <= (band?.max_months ?? Infinity);
}

export function ageText({ min_months: min, max_months: max }: AgeBand): string {
  if (min != null && max != null && min % 12 === 0 && max % 12 === 11) {
    const first = min / 12;
    const last = Math.floor(max / 12);
    if (first !== last) return first + '–' + last + ' years';
  }
  const fmt = (months: number) => (months >= 12 && months % 12 === 0 ? months / 12 + 'y' : months + 'm');
  if (min == null) return max == null ? 'Check with provider' : 'Up to ' + fmt(max);
  if (max == null) return min === 0 ? 'From birth' : fmt(min) + '+';
  return fmt(min) + '–' + fmt(max);
}

export function matches(activity: Activity, venue: Venue | undefined, filters: Filters): boolean {
  if (filters.visited && activity.visit_status !== 'visited') return false;
  if (filters.category && activity.category !== filters.category) return false;
  if (filters.setting && activity.setting !== filters.setting && activity.setting !== 'mixed') return false;
  if (filters.area && venue?.area !== filters.area) return false;
  if (filters.age) {
    const age = Number(filters.age);
    if (!includesAge(activity.admission_age, age)) return false;
    if (!includesAge(recommendedAge(activity), age)) return false;
  }
  if (filters.budget && (activity.price_from_gbp == null || activity.price_from_gbp > Number(filters.budget)))
    return false;
  return true;
}

function londonDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', dateStyle: 'short' }).format(date);
}

export function dateOptions(when: string, today = new Date()): string[] {
  // Shift calendar days rather than instants, including around the DST transitions.
  const date = new Date(londonDate(today) + 'T12:00:00Z');
  const offset = (date.getUTCDay() + 6) % 7;
  const iso = () => date.toISOString().slice(0, 10);
  if (when === 'tomorrow') date.setUTCDate(date.getUTCDate() + 1);
  if (when === 'weekend') {
    date.setUTCDate(date.getUTCDate() + Math.max(0, 5 - offset));
    const result = [iso()];
    if (offset !== 6) {
      date.setUTCDate(date.getUTCDate() + 1);
      result.push(iso());
    }
    return result;
  }
  return [iso()];
}

export function listedSessions(activity: Activity, when: string, now = new Date()) {
  const dates = dateOptions(when, now);
  const coverage = activity.schedule_coverage;
  return (activity.occurrences ?? [])
    .filter((event) => {
      const date = londonDate(new Date(event.start));
      return (
        !event.cancelled &&
        (when === 'any' || dates.includes(date)) &&
        (!coverage || (date >= coverage.valid_from && date <= coverage.valid_until)) &&
        new Date(event.end ?? event.start) >= now
      );
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}

function londonTime(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

export function timing(
  activity: Activity,
  when: string,
  now = new Date(),
): 'scheduled' | 'check' | 'exclude' {
  if (activity.status === 'temporarily-closed') return when === 'any' ? 'check' : 'exclude';
  if (when === 'any') return 'check';
  // Programme overviews have no physical performance to recommend for a specific day.
  if (activity.kind === 'event' && activity.programme_id && !activity.venue_id) return 'exclude';
  // A term course is never a spontaneous drop-in, even if it has dated meetings.
  if (activity.kind === 'course' || activity.booking === 'term') return 'exclude';
  const dates = dateOptions(when, now);
  if (listedSessions(activity, when, now).length) return 'scheduled';
  const coverage = activity.schedule_coverage;
  if (coverage && dates.every((date) => date >= coverage.valid_from && date <= coverage.valid_until))
    return 'exclude';
  if (activity.kind === 'event' && activity.occurrences?.length) return 'exclude';
  // Weekly patterns are indicative and cannot confirm holiday exceptions.
  if (activity.kind === 'recurring' && activity.weekly?.length) {
    const matching = activity.weekly.some((slot) =>
      dates.some(
        (date) =>
          (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7 === slot.weekday &&
          (!slot.valid_from || date >= slot.valid_from) &&
          (!slot.valid_until || date <= slot.valid_until) &&
          (date !== londonDate(now) || (slot.end ?? slot.start).slice(0, 5) >= londonTime(now)),
      ),
    );
    if (!matching) return 'exclude';
  }
  return 'check';
}

export function sessionLabel(event: NonNullable<Activity['occurrences']>[number]): string {
  const start = new Date(event.start);
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(start);
  return (
    day +
    ' · ' +
    londonTime(start) +
    (event.end ? '–' + londonTime(new Date(event.end)) : '') +
    (event.location ? ' · ' + event.location : '')
  );
}

export function weeklyLabel(slot: NonNullable<Activity['weekly']>[number]): string {
  return (
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][slot.weekday] +
    ' ' +
    slot.start.slice(0, 5) +
    (slot.end ? '–' + slot.end.slice(0, 5) : '') +
    (slot.label ? ' · ' + slot.label : '') +
    (slot.valid_from && slot.valid_until ? ' (' + slot.valid_from + ' to ' + slot.valid_until + ')' : '')
  );
}

export function diverse<T extends { category: string }>(items: T[], max: number): T[] {
  const queue = [...items];
  const chosen: T[] = [];
  for (const item of queue) {
    if (chosen.length === max) break;
    if (!chosen.some((other) => other.category === item.category)) chosen.push(item);
  }
  for (const item of queue) {
    if (chosen.length === max) break;
    if (!chosen.includes(item)) chosen.push(item);
  }
  return chosen;
}

export const recommendationBatchSize = 6;

/**
 * Keep every matching idea in a stable, duplicate-free order. With a location,
 * shuffle the featured idea within the nearest mapped batch; retain distance
 * order for the alternatives.
 */
export function recommendationOrder<T extends { category: string }>(
  items: T[],
  shuffle: number,
  distance?: (item: T) => number,
): T[] {
  if (distance) {
    const ranked = items.map((item) => ({ item, km: distance(item) })).sort((a, b) => a.km - b.km);
    const nearby = ranked.filter(({ km }) => Number.isFinite(km)).slice(0, recommendationBatchSize);
    if (nearby.length) {
      const featured = nearby[shuffle % nearby.length]!.item;
      return [featured, ...ranked.filter(({ item }) => item !== featured).map(({ item }) => item)];
    }
  }
  const offset = shuffle % Math.max(items.length, 1);
  const rotated = [...items.slice(offset), ...items.slice(0, offset)];
  return diverse(rotated, items.length);
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2;
  const y = Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(x + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * y));
}
