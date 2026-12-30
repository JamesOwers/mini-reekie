// Read public schedules only. Do not visit booking links or retain personal data.
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const providers = {
  'portobello-swim': 'https://www.edinburghleisure.co.uk/venues/portobello-swim-centre/?tab=pool',
  'commonwealth-swim': 'https://www.edinburghleisure.co.uk/venues/royal-commonwealth-pool/?tab=pool',
  'baby-sensory': 'https://www.babysensory.com/edinburgh-city/timetable',
};

export async function readPool(page) {
  await page
    .locator('.timetable__dayItem .timetable__dayActivity')
    .first()
    .waitFor({ timeout: 25000, state: 'attached' });
  return page.locator('.timetable__dayItem').evaluateAll((days) =>
    days.map((day) => ({
      day: day.querySelector('.timetable__shortDate--date')?.textContent.trim(),
      month: day.querySelector('.timetable__shortDate--month')?.textContent.trim(),
      rows: Array.from(day.querySelectorAll('.timetable__dayActivity')).map((row) => ({
        title: row.querySelector('.timetable__dayActivityTitle')?.textContent.trim(),
        location: row.querySelector('.timetable_dayActivityLocationName')?.textContent.trim(),
        time: row.querySelector('.timetable__dayActivityTime')?.textContent.trim(),
      })),
    })),
  );
}

export async function readCourses(page) {
  await page.locator('#TimeTable > tbody > tr').nth(1).waitFor({ timeout: 25000, state: 'attached' });
  return page.locator('#TimeTable > tbody > tr').evaluateAll((rows) =>
    rows
      .map((row) => Array.from(row.children).filter((e) => e.tagName === 'TD'))
      .filter((cells) => cells.length === 5 && cells[0].innerText.trim() !== 'Venue')
      .map((cells) => ({
        venue: cells[0].innerText.trim(),
        term: cells[1].innerText.trim(),
        time: cells[2].innerText.trim(),
        age: cells[3].innerText.trim(),
        booking: cells[4].innerText.includes('WAIT LIST') ? 'waitlist' : 'check',
      })),
  );
}

export async function observe(destination) {
  const browser = await chromium.launch();
  const sources = {};
  const observed = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', dateStyle: 'short' }).format(
    new Date(),
  );
  try {
    for (const [id, url] of Object.entries(providers)) {
      const page = await browser.newPage({ timezoneId: 'Europe/London', locale: 'en-GB' });
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        if (id !== 'baby-sensory' && new URL(page.url()).searchParams.get('tab') !== 'pool') {
          throw new Error('Pool tab not loaded');
        }
        const rows = await (id === 'baby-sensory' ? readCourses(page) : readPool(page));
        if (!rows.length) throw new Error('No timetable rows');
        sources[id] = { rows };
      } catch {
        sources[id] = { error: 'Public timetable could not be read; last successful observation retained.' };
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  await writeFile(destination, JSON.stringify({ observed, sources }, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Usage: node schedule-observations.mjs OUTPUT');
  await observe(process.argv[2]);
}
