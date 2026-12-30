import { describe, expect, it } from 'vitest';
import { defaults, diverse, matches, timing } from '../src/find';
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
  it('never treats unknown price as free', () => {
    expect(matches(activity, undefined, { ...defaults, budget: '0' })).toBe(false);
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
