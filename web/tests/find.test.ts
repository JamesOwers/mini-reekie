import { describe, expect, it } from 'vitest';
import { defaults, diverse, matches, matchesSearch, recommendationOrder, timing } from '../src/find';
import type { Activity } from '../src/generated/catalogue';
const activity: Activity = {
  id: 'a',
  name: 'Test',
  description: 'Test',
  category: 'music',
  kind: 'place',
  visit_status: 'visited',
  sources: ['s'],
  price_from_gbp: null,
};
describe('discovery', () => {
  it('matches partial names and nicknames regardless of case and whitespace', () => {
    const park = { ...activity, name: 'Straiton Place Park (Pirate Park)' };
    expect(matchesSearch(park, undefined, '  PIRate  pa ')).toBe(true);
    expect(matchesSearch(park, undefined, 'straiton')).toBe(true);
    expect(matchesSearch(park, undefined, '   ')).toBe(true);
    expect(matchesSearch(park, undefined, 'swimming')).toBe(false);
  });
  it('finds related activities by provider and programme across venues', () => {
    const groups = new Map([
      ['provider', 'Merbabies'],
      ['programme', 'Baby swimming'],
    ]);
    const lesson = { ...activity, provider_id: 'provider', programme_id: 'programme' };
    const venue = { id: 'pool', name: 'Pool', area: 'Portobello', sources: ['s'] };
    expect(matchesSearch(lesson, venue, 'merbabies portobello', groups)).toBe(true);
    expect(matchesSearch(lesson, undefined, 'baby swimming', groups)).toBe(true);
    expect(matchesSearch(activity, venue, 'merbabies', groups)).toBe(false);
  });
  it('never treats unknown price as free', () => {
    expect(matches(activity, undefined, { ...defaults, budget: '0' })).toBe(false);
  });
  it('keeps venue-less programme overviews in Any time only', () => {
    const overview: Activity = { ...activity, kind: 'event', programme_id: 'festival' };
    expect(timing(overview, 'any')).toBe('check');
    for (const when of ['today', 'tomorrow', 'weekend']) {
      expect(timing(overview, when)).toBe('exclude');
    }
  });
  it('does not present term courses as available today', () => {
    expect(timing({ ...activity, kind: 'course', booking: 'term' }, 'today')).toBe('exclude');
  });
  it('does not offer closed venues today', () => {
    expect(timing({ ...activity, status: 'temporarily-closed' }, 'today')).toBe('exclude');
  });
  it('selects diverse categories', () => {
    expect(
      diverse([{ category: 'a' }, { category: 'a' }, { category: 'b' }], 2).map((a) => a.category),
    ).toEqual(['a', 'b']);
  });
  it('orders every match once and cycles the featured idea', () => {
    const ideas = ['a', 'a', 'b', 'c', 'b', 'c', 'a', 'd'].map((category, id) => ({ category, id }));
    const first = recommendationOrder(ideas, 0);
    expect(first.slice(0, 4).map((idea) => idea.category)).toEqual(['a', 'b', 'c', 'd']);
    for (let offset = 0; offset < ideas.length; offset++) {
      const ordered = recommendationOrder(ideas, offset);
      expect(ordered[0]).toBe(ideas[offset]);
      expect(new Set(ordered)).toEqual(new Set(ideas));
      expect(ordered).toHaveLength(ideas.length);
    }
    expect(recommendationOrder([], 5)).toEqual([]);
    expect(recommendationOrder(ideas.slice(0, 1), 5)).toEqual(ideas.slice(0, 1));
  });
  it('shuffles only the nearest mapped batch and keeps nearby alternatives distance-ordered', () => {
    const ideas = [7, 1, 5, Infinity, 2, 6, 4, 3].map((km) => ({ category: 'a', km }));
    const distance = (idea: (typeof ideas)[number]) => idea.km;
    const first = recommendationOrder(ideas, 0, distance);
    expect(first.map(distance)).toEqual([1, 2, 3, 4, 5, 6, 7, Infinity]);
    const shuffled = recommendationOrder(ideas, 1, distance);
    expect(shuffled.map(distance)).toEqual([2, 1, 3, 4, 5, 6, 7, Infinity]);
    expect(recommendationOrder(ideas, 6, distance)).toEqual(first);
    expect(recommendationOrder(ideas, 3, () => Infinity)).toEqual(recommendationOrder(ideas, 3));
  });
});

describe('verified schedule windows', () => {
  const now = new Date('2026-12-30T09:00:00Z');
  const swim: Activity = {
    ...activity,
    kind: 'recurring',
    booking: 'session',
    schedule_coverage: { valid_from: '2026-12-30', valid_until: '2027-01-06', source: 's' },
    occurrences: [
      { id: 'swim', start: '2027-01-03T14:00:00+00:00', end: '2027-01-03T14:54:00+00:00', source: 's' },
    ],
  };
  it('excludes holiday closure but includes the verified weekend session', () => {
    expect(timing(swim, 'today', now)).toBe('exclude');
    expect(timing(swim, 'weekend', now)).toBe('scheduled');
  });
  it('never promises dates beyond the approved coverage', () => {
    expect(timing(swim, 'today', new Date('2027-01-07T09:00:00Z'))).toBe('check');
  });
  it('excludes a term course with a listed occurrence', () => {
    expect(timing({ ...swim, kind: 'course', booking: 'term' }, 'weekend', now)).toBe('exclude');
  });
  it('excludes cancelled sessions', () => {
    expect(
      timing({ ...swim, occurrences: [{ ...swim.occurrences![0]!, cancelled: true }] }, 'weekend', now),
    ).toBe('exclude');
  });
  it('matches Monday-indexed weekly timetables and checks bounds', () => {
    const weekly: Activity = {
      ...activity,
      kind: 'recurring',
      weekly: [{ weekday: 2, start: '10:30', end: '11:00', source: 's', valid_until: '2026-12-31' }],
    };
    expect(timing(weekly, 'today', now)).toBe('check');
    expect(timing(weekly, 'tomorrow', now)).toBe('exclude');
    expect(timing(weekly, 'today', new Date('2027-01-06T09:00:00Z'))).toBe('exclude');
  });
});

describe('age suitability', () => {
  const listed = { ...activity, min_age_months: 48, max_age_months: 72 };
  const provider = { ...listed, provider_age: { min_months: 36, max_months: 155, source: 's' } };
  const park = {
    ...provider,
    practical_age: { min_months: 12, recorded: '2026-12-30', note: 'Toddler play' },
    admission_age: { min_months: 0, max_months: 191, source: 's' },
  };
  const accepts = (item: Activity, age: string) => matches(item, undefined, { ...defaults, age });

  it('prefers first-hand ages, then provider guidance, then unverified ages', () => {
    expect(accepts(park, '30')).toBe(true);
    expect(accepts(park, '6')).toBe(false);
    expect(accepts(provider, '30')).toBe(false);
    expect(accepts(provider, '42')).toBe(true);
    expect(accepts(listed, '42')).toBe(false);
    expect(accepts(activity, '42')).toBe(true);
  });

  it('enforces admission limits even for open-ended recommendations', () => {
    expect(accepts(park, '191')).toBe(true);
    expect(accepts(park, '192')).toBe(false);
    const restricted = { ...park, admission_age: { min_months: 36, source: 's' } };
    expect(accepts(restricted, '30')).toBe(false);
    expect(accepts(restricted, '36')).toBe(true);
    expect(accepts(restricted, '')).toBe(true);
  });
});
