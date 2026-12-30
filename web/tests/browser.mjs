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
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.goto('http://localhost:4173/mini-reekie/');
      await page.getByRole('button', { name: 'Find something to do' }).click();
      await page.locator('.activity-card').first().waitFor();
      await page.getByRole('button', { name: 'Spend nothing' }).click();
      const cards = await page.locator('.activity-card').count();
      assert(cards > 0);
      await page.reload();
      assert(
        await page.locator('[data-quick="free"]').evaluate((node) => node.classList.contains('selected')),
      );
      await page.getByRole('button', { name: 'Explore', exact: true }).click();
      await page.locator('#map').waitFor();
      const mapBox = await page.locator('#map-section').boundingBox();
      const resultsBox = await page.locator('#results').boundingBox();
      assert(mapBox && resultsBox && mapBox.y + mapBox.height <= resultsBox.y);
      assert(await page.locator('body').evaluate((node) => node.scrollWidth <= innerWidth));
      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
