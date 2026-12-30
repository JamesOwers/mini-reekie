// Test the DOM adapter against minimal fixtures without contacting providers.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readCourses, readPool } from '../schedule-observations.mjs';

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent(`<ul><li class="timetable__dayItem">
    <span class="timetable__shortDate--date">3</span><span class="timetable__shortDate--month">jan</span>
    <div class="timetable__dayActivity"><span class="timetable_dayActivityLocationName">Small Pool</span>
    <div class="timetable__dayActivityTime">09:00 - 09:45</div><h4 class="timetable__dayActivityTitle">Casual Swimming</h4></div>
  </li></ul>`);
  assert.deepEqual(await readPool(page), [
    {
      day: '3',
      month: 'jan',
      rows: [{ title: 'Casual Swimming', location: 'Small Pool', time: '09:00 - 09:45' }],
    },
  ]);
  await page.setContent(`<table id="TimeTable"><tbody>
    <tr><td>Venue</td><td>Day</td><td>Time</td><td>Age</td><td>Book</td></tr>
    <tr><td>Ocean Terminal<br>Ocean Drive, Edinburgh</td><td>Monday 11 Jan 2027 - 29 Mar 27</td><td>11:15 - 12:15</td><td>6 to 13 months</td><td><table><tr><td>WAIT LIST</td></tr></table></td></tr>
  </tbody></table>`);
  assert.deepEqual(await readCourses(page), [
    {
      venue: 'Ocean Terminal\nOcean Drive, Edinburgh',
      term: 'Monday 11 Jan 2027 - 29 Mar 27',
      time: '11:15 - 12:15',
      age: '6 to 13 months',
      booking: 'waitlist',
    },
  ]);
} finally {
  await browser.close();
}
