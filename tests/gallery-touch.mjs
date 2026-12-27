import { chromium } from '@playwright/test';
import { createPreviewServer } from '../scripts/preview.mjs';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { basePath } = JSON.parse(readFileSync('.astro/autuswing-build.json', 'utf8'));
const server = await createPreviewServer('dist', basePath);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const url = origin + basePath + 'welcome/';
let browser;
try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
  for (const [width, height] of [[390, 844], [844, 390]]) {
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
      colorScheme: width < height ? 'dark' : 'light', reducedMotion: width < height ? 'reduce' : 'no-preference',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(4000);
    let single = false;
    await page.route('**/*', async (route) => {
      const request = route.request().url();
      if (!request.startsWith(origin + '/')) return route.abort();
      if (request.endsWith('.test.svg')) {
        return route.fulfill({ contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900"><rect width="100%" height="100%" fill="green"/></svg>' });
      }
      if (request !== url) return route.continue();
      const response = await route.fetch();
      const body = (await response.text()).replace(/(<[^>]+class="[^"]*\bprose\b[^"]*"[^>]*>)/,
        '$1<img id="first" src="one.test.svg" alt="One"><img src="two.test.svg" alt="Two">');
      await route.fulfill({ response, body: single ? body.replace('<img src="two.test.svg" alt="Two">', '') : body });
    });
    await page.goto(url);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
    const dialog = page.locator('.image-dialog');
    const img = dialog.locator('img');
    const stage = dialog.locator('.image-stage');
    const zoom = dialog.locator('.image-zoom');
    const swipe = async (x, y, dx, dy = 0) => {
      await touch('touchStart', [x, y]);
      await touch('touchMove', [x + dx, y + dy]);
      await touch('touchEnd');
      await page.waitForTimeout(80);
    };
    await page.locator('#first').tap();
    await dialog.waitFor();
    await img.evaluate((el) => el.decode());
    const fit = await img.boundingBox();
    const x = Math.round(fit.x + fit.width / 2);
    const y = Math.round(fit.y + fit.height / 2);
    const current = () => img.getAttribute('alt');
    const pressed = () => zoom.getAttribute('aria-pressed');
    await swipe(x, y, -85);
    assert.equal(await current(), 'Two');
    assert.equal(await pressed(), 'false');
    await swipe(x, y, 85);
    assert.equal(await current(), 'One');
    await swipe(x, y, -20, 75);
    assert.equal(await current(), 'One');
    assert.equal(await pressed(), 'false');
    await touch('touchStart', [x - 24, y], [x + 24, y]);
    await touch('touchMove', [x - 96, y], [x + 96, y]);
    await page.waitForTimeout(80);
    const enlarged = await img.boundingBox();
    assert.ok(enlarged.width > fit.width * 3.8);
    assert.ok(Math.abs(enlarged.x + enlarged.width / 2 - x) < 5);
    assert.equal(await pressed(), 'true');
    const offset = () => stage.evaluate((el) => el.scrollLeft);
    const before = await offset();
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd', touchPoints: [{ id: 1, x: x + 96, y }],
    });
    await touch('touchMove', [x - 32, y]);
    await touch('touchEnd');
    assert.ok(await offset() < before - 40);
    await swipe(x, y, -85);
    assert.ok(await offset() > before);
    assert.equal(await current(), 'One');
    await touch('touchStart', [x - 100, y], [x + 100, y]);
    await touch('touchMove', [x - 15, y], [x + 15, y]);
    await touch('touchEnd');
    assert.equal(await pressed(), 'false');
    assert.equal(await current(), 'One');
    assert.equal(await page.evaluate(() => visualViewport.scale), 1);
    await touch('touchStart', [x, y]);
    await touch('touchMove', [x - 70, y]);
    await touch('touchCancel');
    assert.equal(await current(), 'One');
    await page.touchscreen.tap(x, y);
    assert.equal(await pressed(), 'true');
    await dialog.locator('.image-next').tap();
    assert.equal(await current(), 'Two');
    assert.equal(await pressed(), 'false');
    await dialog.locator('.image-close').tap();
    await dialog.waitFor({ state: 'hidden' });
    single = true;
    await page.reload();
    await page.locator('#first').tap();
    await dialog.waitFor();
    await img.evaluate((el) => el.decode());
    assert.equal(await dialog.locator('.image-next').isVisible(), false);
    await swipe(x, y, -85);
    assert.equal(await dialog.isVisible(), true);
    assert.equal(await pressed(), 'false');
    await touch('touchStart', [x - 10, y], [x + 10, y]);
    await touch('touchMove', [x - 90, y], [x + 90, y]);
    await touch('touchEnd');
    const capped = await img.boundingBox();
    assert.ok(Math.abs(capped.width / fit.width - 5) < 0.02);
    const vertical = await stage.evaluate((el) => el.scrollTop);
    await swipe(x, y, 0, 60);
    assert.ok(await stage.evaluate((el) => el.scrollTop) < vertical);
    await dialog.locator('.image-close').tap();
    await dialog.waitFor({ state: 'hidden' });
    await page.locator('#first').tap();
    assert.equal(await pressed(), 'false');
    assert.deepEqual(errors, []);
    console.log('PASS', width, height, 'swipe, pinch, pan, tap, navigation, close');
    await page.close();
  }
} finally {
  await browser?.close();
  server.close();
}
