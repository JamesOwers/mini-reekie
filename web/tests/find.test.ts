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
