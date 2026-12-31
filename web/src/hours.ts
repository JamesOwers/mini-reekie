import type { OpeningRule } from './generated/catalogue';
import { dateOptions } from './find';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const dateLabel = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/London',
});

export function openingWeek(rules: OpeningRule[], now = new Date()) {
  // Advance calendar dates at noon so a clock change never repeats or skips a day.
  const day = new Date(dateOptions('today', now)[0] + 'T12:00:00Z');
  return Array.from({ length: 7 }, () => {
    const date = day.toISOString().slice(0, 10);
    const weekday = weekdays[day.getUTCDay()]!;
    const matching = rules.filter((rule) => rule.days.includes(weekday));
    const exception = matching.find(
      (rule) => rule.valid_from && rule.valid_until && rule.valid_from <= date && date <= rule.valid_until,
    );
    const rule = exception ?? matching.find((item) => !item.valid_from);
    const label = dateLabel.format(day);
    day.setUTCDate(day.getUTCDate() + 1);
    let hours = 'Check with venue';
    if (rule?.status === 'closed') hours = 'Closed';
    if (rule?.status === 'appointment') hours = 'By appointment';
    if (rule?.status === 'open') hours = rule.intervals!.map((span) => span.replace('-', '–')).join(', ');
    return { label, hours, source: rule?.source };
  });
}
