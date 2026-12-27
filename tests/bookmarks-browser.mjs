import { chromium, webkit, expect } from '@playwright/test';
import { createPreviewServer } from '../scripts/preview.mjs';
import { readFileSync } from 'node:fs';

const { basePath } = JSON.parse(readFileSync('.astro/autuswing-build.json', 'utf8'));
const server = await createPreviewServer('dist', basePath);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const root = origin + basePath;
const mobile = process.argv[2] === 'webkit';
let browser;
try {
  browser = await (mobile ? webkit : chromium).launch(mobile ? {} : { channel: 'msedge' });
  const page = await browser.newPage({
    viewport: { width: mobile ? 320 : 1440, height: 800 }, hasTouch: mobile,
    colorScheme: mobile ? 'dark' : 'light', reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => route.request().url().startsWith(root) ? route.continue() : route.abort());
  const click = (selector) => mobile ? page.locator(selector).first().tap() : page.locator(selector).first().click();
  const open = '.bookmark-open';
  const save = '.bookmark-toggle';
  const rows = page.locator('#bookmarks li');
  await page.goto(root);
  await click(open);
  await expect(page.locator('.bookmark-empty')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator(open)).toBeFocused();
  await click('.search-open:visible');
  // Use a real paragraph from the current build, including translated demo posts.
  const posts = JSON.parse(readFileSync('dist/search.json', 'utf8'));
  const post = posts.find((item) => item.anchors?.some((entry) => !entry[3]));
  const paragraph = post?.anchors.find((entry) => !entry[3]);
  const query = process.argv[3] || (paragraph &&
    Array.from(post.content.slice(paragraph[0], paragraph[1])).slice(0, 18).join('').trim());
  if (!query) throw new Error('Build with an indexed paragraph or supply a search query.');
  await page.fill('#search-input', query);
  await click('.search-results a');
  await page.waitForURL('**/#*');
  const path = new URL(page.url()).pathname;
  await expect(page.locator('.prose :target')).toBeInViewport();
  await click(save);
  await expect(page.locator(save)).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator(save)).toHaveAttribute('aria-pressed', 'true');
  await click(open);
  await expect(rows).toHaveCount(1);
  await expect(rows.locator('time')).toHaveText(/\d{4}/);
  await expect(rows.locator('a')).toHaveAttribute('href', path);
  const close = await page.locator('#bookmarks header button').boundingBox();
  expect(Math.min(close.width, close.height)).toBeGreaterThanOrEqual(44);
  await click('#bookmarks header button');
  await page.goBack();
  await page.waitForURL(root);
  if (await page.locator('.search-dialog').isVisible()) await page.keyboard.press('Escape');
  await click(open);
  await expect(rows).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    document.getElementById('bookmarks').scrollWidth <= document.getElementById('bookmarks').clientWidth)).toBe(true);
  await click('#bookmarks li a');
  await page.waitForURL(origin + path);
  await click(open);
  await click('#bookmarks li button');
  await expect(page.locator('.bookmark-empty')).toBeVisible();
  await expect(page.locator('#bookmarks header button')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator(save)).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
  console.log('PASS', mobile ? 'WebKit touch' : 'Edge desktop', path);
  if (!mobile) {
    const plain = await browser.newPage({ javaScriptEnabled: false });
    await plain.goto(origin + path);
    await expect(plain.locator('.article .prose')).toBeVisible();
    await expect(plain.locator(save)).toBeHidden();
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('unavailable'); } });
      HTMLDialogElement.prototype.showModal = undefined;
    });
    await page.reload();
    await click(save);
    await expect(page.locator(save)).toHaveAttribute('aria-pressed', 'false');
    await click(open);
    await expect(page.locator('#bookmarks [role=status]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator(open)).toBeFocused();
    console.log('PASS no JS, unavailable storage, legacy dialog');
  }
} finally {
  await browser?.close();
  server.close();
}
