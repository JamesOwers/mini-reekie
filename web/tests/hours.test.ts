import { describe, expect, it } from 'vitest';
import { openingWeek } from '../src/hours';
import type { OpeningRule } from '../src/generated/catalogue';

describe('Edinburgh opening times', () => {
  const regular: OpeningRule = {
    days: ['Wed'],
    status: 'open',
    intervals: ['09:15-14:15', '15:30-17:00'],
    source: 's',
  };
  it('keeps split intervals and distinguishes unknown days', () => {
    const week = openingWeek([regular], new Date('2027-01-06T11:00Z'));
    expect(week[0]?.hours).toBe('09:15–14:15, 15:30–17:00');
    expect(week[1]?.hours).toBe('Check with venue');
  });
  it('applies inclusive exceptions before regular hours', () => {
    const closed: OpeningRule = {
      source: 'holiday',
      days: ['Wed'],
      status: 'closed',
      valid_from: '2027-01-06',
      valid_until: '2027-01-06',
    };
    const rules = [regular, closed];
    expect(openingWeek(rules, new Date('2027-01-06T12:00Z'))[0]?.hours).toBe('Closed');
    expect(openingWeek(rules, new Date('2027-01-13T12:00Z'))[0]?.source).toBe('s');
  });
  it('uses London dates and includes seven distinct days across a clock change', () => {
    const rule: OpeningRule = { days: ['Sun'], status: 'appointment', source: 's' };
    const week = openingWeek([rule], new Date('2027-10-30T23:30Z'));
    expect(week[0]?.hours).toBe('By appointment');
    expect(new Set(week.map((day) => day.label)).size).toBe(7);
  });
});
