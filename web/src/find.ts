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

export function matches(activity: Activity, venue: Venue | undefined, filters: Filters): boolean {
  if (filters.visited && activity.visit_status !== 'visited') return false;
  if (filters.category && activity.category !== filters.category) return false;
  if (filters.setting && activity.setting !== filters.setting && activity.setting !== 'mixed') return false;
  if (filters.area && venue?.area !== filters.area) return false;
  if (filters.age) {
    const age = Number(filters.age);
    if (activity.min_age_months != null && age < activity.min_age_months) return false;
    if (activity.max_age_months != null && age > activity.max_age_months) return false;
  }
  if (filters.budget && (activity.price_from_gbp == null || activity.price_from_gbp > Number(filters.budget)))
    return false;
  return true;
}

function londonDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', dateStyle: 'short' }).format(date);
}

export function dateOptions(when: string, today = new Date()): string[] {
  const date = new Date(today);
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short' }).format(date);
  const offset = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(day);
  if (when === 'tomorrow') date.setUTCDate(date.getUTCDate() + 1);
  if (when === 'weekend') {
    date.setUTCDate(date.getUTCDate() + Math.max(0, 5 - offset));
    const result = [londonDate(date)];
    if (offset !== 6) {
      date.setUTCDate(date.getUTCDate() + 1);
      result.push(londonDate(date));
    }
    return result;
  }
  return [londonDate(date)];
}

export function timing(
  activity: Activity,
  when: string,
  now = new Date(),
): 'scheduled' | 'check' | 'exclude' {
  if (activity.status === 'temporarily-closed') return when === 'any' ? 'check' : 'exclude';
  if (when === 'any') return 'check';
  const dates = dateOptions(when, now);
  const occurrences = activity.occurrences ?? [];
  if (
    occurrences.some(
      (event) =>
        !event.cancelled &&
        dates.includes(londonDate(new Date(event.start))) &&
        new Date(event.end ?? event.start) >= now,
    )
  )
    return 'scheduled';
  if (activity.kind === 'event' && occurrences.length) return 'exclude';
  if (activity.kind === 'course' || activity.booking === 'term') return 'exclude';
  // Recurring slots need provider confirmation (closures, holidays, cancellations).
  if (activity.kind === 'recurring' && activity.weekly?.length) {
    const matching = activity.weekly.some((slot) =>
      dates.some((d) => new Date(d + 'T12:00:00Z').getUTCDay() === slot.weekday),
    );
    if (!matching) return 'exclude';
  }
  return 'check';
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

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2;
  const y = Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(x + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * y));
}
