import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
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
    for (const width of [390, 1280]) {
      const mobile = width === 390;
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        hasTouch: mobile,
        isMobile: mobile,
        geolocation: { latitude: 55.953, longitude: -3.16 },
        permissions: ['geolocation'],
      });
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
      assert(await panel.evaluate((node) => node.open));
      assert(await page.locator('#age').isVisible());
      assert(await shuffle.isVisible());
      assert.equal(await background(shuffle), 'rgb(230, 107, 77)');
      const shuffleBox = await shuffle.boundingBox();
      const firstCardBox = await firstCard.boundingBox();
      const filtersBox = await panel.boundingBox();
      assert(shuffleBox && shuffleBox.height >= 44);
      assert(filtersBox && shuffleBox.y + shuffleBox.height < filtersBox.y);
      assert(firstCardBox && firstCardBox.y < 900);
      assert(await page.locator('body').evaluate((node) => node.scrollWidth <= innerWidth));
      await page.locator('#when').selectOption('any');
      await activate(page.locator('[data-quick="indoor"]'));
      const beforeShuffle = await resultIds();
      assert(beforeShuffle.length > 1);
      await activate(shuffle);
      assert.notDeepEqual(await resultIds(), beforeShuffle);
      assert.equal(await page.locator('#setting').inputValue(), 'indoor');
      const shuffled = await resultIds();
      await shuffle.press('Space');
      assert.notDeepEqual(await resultIds(), shuffled);
      assert.equal(await page.locator('#setting').inputValue(), 'indoor');
      await activate(page.locator('[data-quick="indoor"]'));
      await activate(page.getByRole('button', { name: 'Spend nothing' }));
      const cards = await page.locator('.activity-card').count();
      assert(cards > 0);
      await page.reload();
      assert(await panel.evaluate((node) => node.open));
      assert(
        await page.locator('[data-quick="free"]').evaluate((node) => node.classList.contains('selected')),
      );
      await page.getByRole('button', { name: 'Explore', exact: true }).click();
      await page.locator('#map').waitFor();
      assert(await page.getByRole('heading', { level: 1, name: 'Explore all activities' }).isVisible());
      assert(await shuffle.isHidden());
      const mapBox = await page.locator('#map-section').boundingBox();
      const resultsBox = await page.locator('#results').boundingBox();
      assert(mapBox && resultsBox && mapBox.y + mapBox.height <= resultsBox.y);
      assert(await page.locator('body').evaluate((node) => node.scrollWidth <= innerWidth));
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
          await button.press('Space');
          assert.equal(await button.getAttribute('aria-pressed'), 'true');
          await button.press('Space');
          assert.equal(await button.getAttribute('aria-pressed'), 'false');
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
        const nearBackground = await background(near);
        await activate(near);
        assert.equal(await near.getAttribute('aria-pressed'), 'false');
        assert.notEqual(await background(near), nearBackground);
        assert.equal(await page.getByText(/km straight-line distance/).count(), 0);
        assert.deepEqual(await resultIds(), beforeNear);
      }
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
      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
