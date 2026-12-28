import { chromium, firefox, webkit } from '@playwright/test';
import assert from 'node:assert/strict';
import { load } from 'cheerio';
import { createPreviewServer } from '../scripts/preview.mjs';

const server = await createPreviewServer('dist');
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const url = origin + (process.env.TOC_ARTICLE || '/welcome/');
const engine = process.argv[2] || 'msedge';
const headings = Array.from({ length: 24 }, (_, n) => [2, 3, 5, 3].map((depth, i) => ({
  id: 'part-' + n + '-' + i, depth,
}))).flat();

let browser;
try {
  browser = await ({ msedge: chromium, chromium, firefox, webkit })[engine].launch({
    channel: engine === 'msedge' ? engine : undefined,
    executablePath: engine === 'chromium' ? process.env.CHROMIUM_EXECUTABLE_PATH : undefined,
  });
  for (const width of [1440, 820, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 800 }, hasTouch: width < 1000,
      reducedMotion: 'reduce', colorScheme: width === 390 ? 'dark' : 'light', serviceWorkers: 'block',
    });
    page.setDefaultTimeout(4000);
    await page.route('**/*', async (route) => {
      const request = route.request().url();
      if (!request.startsWith(origin + '/')) return route.abort();
      if (request !== url) return route.continue();
      const response = await route.fetch();
      const $ = load(await response.text());
      $('.article .prose').html(headings.map(({ depth, id }) =>
        '<h' + depth + ' id="' + id + '">' + id + '</h' + depth + '><p style="height:480px">Text</p>').join(''));
      $('.toc').html(headings.map(({ depth, id }) =>
        '<li class="toc-item toc-level-' + depth + '" style="--depth:' + (depth - 2) +
        '"><a class="toc-link" href="#' + id + '">' + id + '</a></li>').join(''));
      await route.fulfill({ response, body: $.html() });
    });
    const dock = width === 1440;
    const pane = page.locator(dock ? '.reading-sidebar-scroll' : '.contents-dialog');
    const open = async () => {
      if (!dock) await page.locator('.contents-open:visible,.goto-toc:visible').first().tap();
      await pane.waitFor();
    };
    const row = (id) => pane.locator('a[href="#' + id + '"]');
    const toggle = (id) => row(id).locator('..').locator('button');
    const go = async (id) => {
      await page.evaluate((slug) => { location.hash = slug; }, id);
      await row(id).and(page.locator('[aria-current="location"]')).waitFor({ state: 'attached' });
    };
    await page.goto(url);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await page.locator('.reader-open').click();
    await page.locator('#reader-settings [name=font]').selectOption('20');
    await page.locator('.reader-focus').click();
    assert.equal(await pane.isVisible(), false);
    await page.keyboard.press('Escape');
    await open();
    assert.equal(await pane.locator('.toc-toggle').count(), 48);
    const parent = toggle('part-0-0');
    const child = toggle('part-0-1');
    await child.focus();
    await page.keyboard.press('Space');
    assert.equal(await row('part-0-2').isVisible(), false);
    assert.equal(await row('part-0-3').isVisible(), true);
    if (dock) {
      await parent.focus();
      await page.keyboard.press('Enter');
    } else await parent.tap();
    assert.equal(await parent.getAttribute('aria-expanded'), 'false');
    assert.equal(await row('part-0-1').isVisible(), false);
    assert.equal(await page.evaluate(() => location.hash), '');
    await parent.click();
    assert.equal(await child.getAttribute('aria-expanded'), 'false');
    await parent.click();
    if (!dock) await page.keyboard.press('Escape');
    await go('part-0-2');
    await open();
    await row('part-0-2').waitFor();
    assert.equal(await parent.getAttribute('aria-expanded'), 'true');
    if (dock) await go('part-22-2');
    else {
      await row('part-22-2').tap();
      await page.locator('#part-22-2:focus').waitFor();
    }
    const beforeJump = await page.evaluate(() => {
      scrollBy(0, 240);
      return scrollY;
    });
    await open();
    await page.waitForFunction((selector) => {
      const pane = document.querySelector(selector);
      const row = pane.querySelector('.active').getBoundingClientRect();
      const box = pane.getBoundingClientRect();
      return row.top >= box.top && row.bottom <= box.bottom + 1;
    }, dock ? '.reading-sidebar-scroll' : '.contents-dialog');
    await row('part-22-3').click();
    await page.waitForURL(url + '#part-22-3');
    if (!dock) await pane.waitFor({ state: 'hidden' });
    await page.goBack();
    await page.waitForURL(url + '#part-22-2');
    await row('part-22-2').and(page.locator('[aria-current="location"]')).waitFor({ state: 'attached' });
    await page.waitForFunction((y) => Math.abs(scrollY - y) <= 1, beforeJump);
    await page.goForward();
    await page.waitForURL(url + '#part-22-3');
    await row('part-22-3').and(page.locator('[aria-current="location"]')).waitFor({ state: 'attached' });
    if (!dock) await page.locator('#part-22-3:focus').waitFor();
    assert.ok(await page.locator('.reading-progress').evaluate((el) =>
      Number(el.style.getPropertyValue('--reading-progress')) > 0.8));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log('PASS', engine, width);
    await page.close();
  }
} finally {
  await browser?.close();
  server.close();
}
