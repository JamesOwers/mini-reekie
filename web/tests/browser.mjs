import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const catalogue = JSON.parse(readFileSync(new URL('../src/generated/data.json', import.meta.url), 'utf8'));
const areas = new Map(catalogue.venues.map((venue) => [venue.id, venue.area]));
const combinations = [...new Set(catalogue.activities.map((activity) => activity.category))].flatMap(
  (category) =>
    [...new Set(areas.values())].map((area) => ({
      category,
      area,
      count: catalogue.activities.filter(
        (activity) => activity.category === category && areas.get(activity.venue_id) === area,
      ).length,
    })),
);
const singleMatch = combinations.find((combo) => combo.count === 1);
const emptyMatch = combinations.find(
  (combo) => combo.category === singleMatch?.category && combo.count === 0,
);
assert(singleMatch && emptyMatch);

const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--outDir', 'test-dist', '--port', '4173', '--strictPort'],
  { stdio: 'inherit' },
);
try {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch('http://localhost:4173/mini-reekie/')).ok) break;
    } catch {
      /* starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  });
  try {
    async function checkViewport(width) {
      const mobile = width === 390;
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        hasTouch: mobile,
        isMobile: mobile,
        geolocation: { latitude: 55.953, longitude: -3.16 },
        permissions: ['geolocation'],
      });
      // The map geometry is local; avoid external tile loading during this regression.
      await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
      const activate = (button) => (mobile ? button.tap() : button.click());
      const resultIds = () =>
        page.locator('.activity-card').evaluateAll((cards) => cards.map((card) => card.id));
      const background = (button) => button.evaluate((node) => getComputedStyle(node).backgroundColor);
      const assertToggle = async (button, field, value) => {
        const before = await resultIds();
        const beforeStatus = await page.locator('#status').textContent();
        await activate(button);
        assert.equal(await button.getAttribute('aria-pressed'), 'true');
        assert.equal(await page.locator(`#${field}`).inputValue(), value);
        const onBackground = await background(button);
        assert.notEqual(await page.locator('#status').textContent(), beforeStatus);
        await activate(button);
        assert.equal(await button.getAttribute('aria-pressed'), 'false');
        assert.equal(await page.locator(`#${field}`).inputValue(), '');
        // A touch tap or mouse hover must not make a deselected chip look selected.
        assert.notEqual(await background(button), onBackground);
        assert.deepEqual(await resultIds(), before);
        assert.equal(await page.locator('#status').textContent(), beforeStatus);
      };
      await page.goto('http://localhost:4173/mini-reekie/');
      const heading = page.getByRole('heading', {
        level: 1,
        name: 'Finding things for wee rascals to do in Edinburgh.',
      });
      const shuffle = page.getByRole('button', { name: 'Shuffle Ideas' });
      const panel = page.locator('#filter-panel');
      const firstCard = page.locator('.activity-card').first();
      await firstCard.waitFor();
      assert(await heading.isVisible());
      assert.equal(await page.locator('#hero').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Find something to do' }).count(), 0);
      assert.equal(await panel.evaluate((node) => node.open), !mobile);
      assert.equal(await page.locator('#age').isVisible(), !mobile);
      assert(await shuffle.isVisible());
      assert.equal(await background(shuffle), 'rgb(230, 107, 77)');
      const shuffleBox = await shuffle.boundingBox();
      const firstCardBox = await firstCard.boundingBox();
      const filtersBox = await panel.boundingBox();
      assert(shuffleBox && shuffleBox.height >= 44);
      assert(filtersBox && shuffleBox.y + shuffleBox.height < filtersBox.y);
      assert(firstCardBox && firstCardBox.y < 900);
      assert.equal(await page.locator('.featured-card').count(), 1);
      assert.equal(await firstCard.evaluate((card) => card.classList.contains('featured-card')), true);
      const featuredBox = await page.locator('.featured-card').boundingBox();
      const alternativeBox = await page.locator('.activity-card').nth(1).boundingBox();
      assert(featuredBox && alternativeBox && featuredBox.y + featuredBox.height <= alternativeBox.y);
      if (!mobile) assert(featuredBox.width > alternativeBox.width);
      assert(await page.locator('body').evaluate((node) => node.scrollWidth <= innerWidth));
      const cardToggle = firstCard.getByRole('button', { name: 'More details' });
      assert(await firstCard.locator('.card-details').isHidden());
      await activate(cardToggle);
      assert(await firstCard.locator('.card-details').isVisible());
      assert.equal(await firstCard.locator('.card-toggle').getAttribute('aria-expanded'), 'true');
      await firstCard.locator('.card-toggle').press('Space');
      assert(await firstCard.locator('.card-details').isHidden());
      const alternative = page.locator('.activity-card').nth(1);
      await activate(alternative.locator('h3'));
      assert(await alternative.locator('.card-details').isVisible());
      await activate(alternative.locator('.card-toggle'));
      assert(await alternative.locator('.card-details').isHidden());
      if (mobile) await activate(panel.locator('summary'));
      assert(await page.locator('#age').isVisible());
      await page.locator('#when').selectOption('any');
      const beforeCollapse = await resultIds();
      await activate(panel.locator('summary'));
      assert(await page.locator('#age').isHidden());
      assert.deepEqual(await resultIds(), beforeCollapse);
      await activate(panel.locator('summary'));
      assert.equal(await page.locator('#when').inputValue(), 'any');
      await activate(page.locator('[data-quick="indoor"]'));
      const beforeShuffle = await resultIds();
      assert(beforeShuffle.length > 1);
      await activate(shuffle);
      assert.notDeepEqual(await resultIds(), beforeShuffle);
      assert.equal(await page.locator('#setting').inputValue(), 'indoor');
      const shuffled = await resultIds();
      await shuffle.focus();
      await shuffle.press('Space');
      await page.waitForFunction(
        (previous) => document.querySelector('.featured-card')?.id !== previous,
        shuffled[0],
      );
      assert.notDeepEqual(await resultIds(), shuffled);
      assert.equal(await page.locator('#setting').inputValue(), 'indoor');
      await activate(page.locator('[data-quick="indoor"]'));
      await activate(page.getByRole('button', { name: 'Spend nothing' }));
      const cards = await page.locator('.activity-card').count();
      assert(cards > 0);
      await page.reload();
      assert.equal(await panel.evaluate((node) => node.open), !mobile);
      assert(
        await page.locator('[data-quick="free"]').evaluate((node) => node.classList.contains('selected')),
      );
      await page.getByRole('button', { name: 'Explore', exact: true }).click();
      await page.locator('#map').waitFor();
      assert.equal(await panel.evaluate((node) => node.open), !mobile);
      if (mobile) await activate(panel.locator('summary'));
      assert(await page.getByRole('heading', { level: 1, name: 'Explore all activities' }).isVisible());
      assert(await shuffle.isHidden());
      assert.equal(await page.locator('.featured-card').count(), 0);
      assert(await page.locator('#load-more').isHidden());
      const mapBox = await page.locator('#map-section').boundingBox();
      const resultsBox = await page.locator('#results').boundingBox();
      assert(mapBox && resultsBox && mapBox.y + mapBox.height <= resultsBox.y);
      assert(await page.locator('body').evaluate((node) => node.scrollWidth <= innerWidth));
      await page.locator('#reset').click();
      await page.locator('#when').selectOption('any');
      const search = page.getByRole('searchbox', { name: 'Search activities and places' });
      const allExploreIds = await resultIds();
      await search.fill('weehailes');
      await page.locator('#age').selectOption('30');
      assert.deepEqual(await resultIds(), ['weehailes']);
      const park = page.locator('#weehailes');
      assert.match(await park.locator('.meta').innerText(), /Mini Reekie recommends 1y[+]/);
      assert(await park.locator('.card-details').isHidden());
      await activate(park.locator('.card-toggle'));
      const details = await park.locator('.card-details').innerText();
      assert.match(details, /Provider guidance: 3–12 years/);
      assert.match(details, /Admission requirement: 0–15 years/);
      assert.match(details, /Newhailes courtyard/);
      await page.locator('#age').selectOption('6');
      assert.deepEqual(await resultIds(), []);
      await page.locator('#age').selectOption('');
      await search.fill('Tumbles');
      const pin = page.locator('#map .activity-map-marker');
      assert.equal(await pin.innerText(), '🧸');
      await pin.dispatchEvent('click');
      await page.locator('.leaflet-popup-content a[href="#tumbles"]').click();
      const hours = page.locator('#tumbles .opening-hours');
      assert(await hours.first().isVisible());
      assert.equal(await hours.count(), 2);
      assert.match(await hours.first().innerText(), /Soft play hours/);
      assert.match(await hours.last().innerText(), /Venue hours/);
      assert.equal(await hours.first().locator('dd').count(), 7);
      assert(await page.locator('body').evaluate((node) => node.scrollWidth <= innerWidth));
      await search.fill('Clambers');
      const clambers = page.locator('#clambers');
      await activate(clambers.locator('.card-toggle'));
      const clambersDetails = clambers.locator('.card-details');
      const references = await clambersDetails.locator('.opening-hours a').allTextContents();
      assert(references.length > 0);
      assert.equal(new Set(references).size, references.length);
      assert.match(await clambersDetails.innerText(), /21 Dalkeith Road/);
      assert.doesNotMatch(
        await clambersDetails.innerText(),
        /Published coordinates|Soft play at the Royal Commonwealth Pool/,
      );
      assert.equal(await clambersDetails.getByRole('link', { name: 'Public transport ↗' }).count(), 1);
      await search.fill('Bellfield');
      const bellfield = page.locator('#map .activity-map-marker');
      assert.equal(await bellfield.count(), 1);
      assert(Number(await bellfield.innerText()) >= 3);
      await bellfield.dispatchEvent('click');
      assert.equal(await page.locator('.leaflet-popup-content a[href="#busy-bees-bellfield"]').count(), 1);
      assert.equal(await page.locator('.leaflet-popup-content a[href="#porty-judo-bellfield"]').count(), 1);
      await search.fill('PIRATE PARK');
      assert.deepEqual(await resultIds(), ['straiton-place']);
      assert.equal(await page.locator('#map .activity-map-marker').count(), 1);
      await page.locator('#category').selectOption('music');
      assert.equal((await resultIds()).length, 0);
      assert.equal(await page.locator('#map .activity-map-marker').count(), 0);
      assert.match(await page.locator('#status').textContent(), /No matching ideas/);
      await page.getByRole('button', { name: 'Clear search' }).click();
      assert.equal(await search.inputValue(), '');
      assert.equal(await page.locator('#category').inputValue(), 'music');
      await page.locator('#category').selectOption('');
      assert.deepEqual(await resultIds(), allExploreIds);
      const location = page.locator('#show-location');
      const marker = page.locator('#map .visitor-location');
      const beforeLocation = await resultIds();
      await activate(location);
      await marker.waitFor({ state: 'attached' });
      assert.equal(await page.locator('#near').getAttribute('aria-pressed'), 'false');
      assert.deepEqual(await resultIds(), beforeLocation);
      await search.fill('zzzzzz');
      assert.equal(await marker.count(), 1);
      await page.getByRole('button', { name: 'Clear search' }).click();
      await activate(page.locator('#near'));
      await page
        .getByText(/km straight-line distance/)
        .first()
        .waitFor();
      await activate(page.locator('#near'));
      assert.equal(await marker.count(), 1);
      await page.locator('#reset').click();
      assert.equal(await marker.count(), 1);
      await activate(location);
      assert.equal(await marker.count(), 0);
      await page.getByRole('button', { name: 'About', exact: true }).click();
      assert(await page.getByRole('heading', { name: 'About Mini Reekie' }).isVisible());
      assert(await page.locator('#workspace').isHidden());
      await page.getByRole('button', { name: 'Discover', exact: true }).click();
      assert(await heading.isVisible());
      assert(await shuffle.isVisible());
      for (const mode of ['Explore', 'Discover']) {
        await page.getByRole('button', { name: mode, exact: true }).click();
        await page.locator('#reset').click();
        await page.locator('#when').selectOption('any');
        const indoor = page.locator('[data-quick="indoor"]');
        await assertToggle(indoor, 'setting', 'indoor');
        await activate(indoor);
        for (const [quick, field, value] of [
          ['free', 'budget', '0'],
          ['active', 'category', 'active'],
          ['music', 'category', 'music'],
        ]) {
          const button = page.locator(`[data-quick="${quick}"]`);
          await assertToggle(button, field, value);
          assert.equal(await page.locator('#setting').inputValue(), 'indoor');
          await button.focus();
          await button.press('Space');
          await page.locator(`[data-quick="${quick}"][aria-pressed="true"]`).waitFor({ state: 'attached' });
          await button.press('Space');
          await page.locator(`[data-quick="${quick}"][aria-pressed="false"]`).waitFor({ state: 'attached' });
        }
        await activate(indoor);
        assert.equal(await page.locator('#setting').inputValue(), '');

        const near = page.locator('#near');
        const beforeNear = await resultIds();
        await activate(near);
        assert.equal(await near.getAttribute('aria-pressed'), 'true');
        await page
          .getByText(/km straight-line distance/)
          .first()
          .waitFor();
        assert.equal(await page.locator('#map .visitor-location').count(), 0);
        const nearBackground = await background(near);
        await activate(near);
        assert.equal(await near.getAttribute('aria-pressed'), 'false');
        assert.equal(await page.locator('#map .visitor-location').count(), 0);
        assert(await page.locator('#location-legend').isHidden());
        assert.notEqual(await background(near), nearBackground);
        assert.equal(await page.getByText(/km straight-line distance/).count(), 0);
        assert.deepEqual(await resultIds(), beforeNear);
      }
      // Scroll through every eligible record; existing cards must not be replaced
      // and the only featured card must remain the first one.
      await page.locator('#reset').click();
      await page.locator('#when').selectOption('any');
      const total = catalogue.activities.length;
      const initial = await resultIds();
      assert.equal(initial.length, 6);
      const existingFirst = await page.locator('.featured-card').elementHandle();
      while ((await resultIds()).length < total) {
        const previousCount = (await resultIds()).length;
        await page.locator('#load-more').scrollIntoViewIfNeeded();
        await page.waitForFunction(
          (before) => document.querySelectorAll('.activity-card').length > before,
          previousCount,
        );
        const ids = await resultIds();
        assert.equal(new Set(ids).size, ids.length);
        assert.equal(await page.locator('.featured-card').count(), 1);
      }
      assert.equal((await resultIds()).length, total);
      assert.equal(await existingFirst.evaluate((node) => node.isConnected), true);
      assert.match(await page.locator('#status').textContent(), new RegExp(`^${total} of ${total}`));
      assert(await page.locator('#load-more').isHidden());
      assert(await page.locator('#end-results').isVisible());
      await activate(shuffle);
      assert.equal((await resultIds()).length, 6);
      assert.notEqual((await resultIds())[0], initial[0]);
      assert.equal(await page.locator('#when').inputValue(), 'any');

      // Location ranking still allows a new featured idea from nearby matches.
      const beforeNearby = await resultIds();
      await activate(page.locator('#near'));
      await page
        .getByText(/km straight-line distance/)
        .first()
        .waitFor();
      const nearbyFirst = (await resultIds())[0];
      await activate(shuffle);
      assert.notEqual((await resultIds())[0], nearbyFirst);
      assert.equal(await page.locator('#near').getAttribute('aria-pressed'), 'true');
      await activate(page.locator('#near'));
      assert.equal(await page.getByText(/km straight-line distance/).count(), 0);

      assert.deepEqual(await resultIds(), beforeNearby);

      // Locate single-match and empty combinations from the current catalogue, so
      // adding activities later cannot invalidate a hard-coded empty category.
      await page.locator('#category').selectOption(singleMatch.category);
      await page.locator('#area').selectOption(singleMatch.area);
      assert.equal((await resultIds()).length, 1);
      assert.equal(await page.locator('.featured-card').count(), 1);
      assert(await shuffle.isDisabled());
      assert(await page.locator('#load-more').isHidden());
      await page.locator('#area').selectOption(emptyMatch.area);
      assert.equal((await resultIds()).length, 0);
      assert.equal(await page.locator('.featured-card').count(), 0);
      assert(await shuffle.isDisabled());
      assert(await page.locator('#load-more').isHidden());
      assert.match(await page.locator('#status').textContent(), /No matching ideas/);
      await page.locator('#reset').click();

      // Control the geolocation callbacks to verify pending cancellation, reset and denial.
      // The provider is mocked, not a request for the test runner's actual location.
      await page.evaluate(() => {
        window.locationCallbacks = [];
        Object.defineProperty(navigator, 'geolocation', {
          value: {
            getCurrentPosition(success, error) {
              window.locationCallbacks.push({ success, error });
            },
          },
          configurable: true,
        });
      });
      const near = page.locator('#near');
      await activate(near);
      await activate(near);
      await page.evaluate(() =>
        window.locationCallbacks[0].success({ coords: { latitude: 55.953, longitude: -3.16 } }),
      );
      assert.equal(await near.getAttribute('aria-pressed'), 'false');
      assert.equal(await page.getByText(/km straight-line distance/).count(), 0);
      await activate(near);
      await page.locator('#reset').click();
      await page.evaluate(() =>
        window.locationCallbacks[1].success({ coords: { latitude: 55.953, longitude: -3.16 } }),
      );
      assert.equal(await near.getAttribute('aria-pressed'), 'false');
      assert.equal(await page.getByText(/km straight-line distance/).count(), 0);
      await activate(near);
      await page.evaluate(() => window.locationCallbacks[2].error({ code: 1 }));
      assert.equal(await near.getAttribute('aria-pressed'), 'false');
      assert.match(await page.locator('#status').textContent(), /Location unavailable/);
      await page.goto('http://localhost:4173/mini-reekie/?view=explore&activity=tumbles');
      assert(await page.locator('#tumbles .card-details').isVisible());
      await page.reload();
      assert(await page.locator('#tumbles .card-details').isVisible());
      await page.goto('http://localhost:4173/mini-reekie/?view=explore&category=swimming&when=any');
      assert.equal(await page.locator('#category').inputValue(), 'swimming');
      const swimmingIds = await resultIds();
      assert(swimmingIds.length > 0);
      if (mobile) await activate(page.locator('#filter-panel summary'));
      await page.locator('#category').selectOption('music');
      await page.goBack();
      assert.deepEqual(await resultIds(), swimmingIds);
      await page.reload();
      assert.deepEqual(await resultIds(), swimmingIds);
      await page.goto('http://localhost:4173/mini-reekie/?view=explore&activity=missing');
      assert.match(await page.locator('#status').textContent(), /no longer available/);
      await page.close();
    }
    // Keyboard interactions require exclusive browser focus across viewport checks.
    await checkViewport(390);
    await checkViewport(1280);
    const manual = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await manual.addInitScript(() =>
      Object.defineProperty(window, 'IntersectionObserver', { value: undefined, configurable: true }),
    );
    await manual.goto('http://localhost:4173/mini-reekie/');
    await manual.locator('#when').selectOption('any');
    assert.equal(await manual.locator('.activity-card').count(), 6);
    const load = manual.getByRole('button', { name: 'Load more ideas' });
    await load.focus();
    await manual.keyboard.press('Enter');
    await manual.waitForFunction(() => document.querySelectorAll('.activity-card').length === 12);
    assert.equal(
      await manual.evaluate(() => document.activeElement?.id),
      await manual.locator('.activity-card').nth(6).getAttribute('id'),
    );
    await manual.close();
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
