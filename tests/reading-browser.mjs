import { chromium } from '@playwright/test';
import { createPreviewServer } from '../scripts/preview.mjs';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { basePath } = JSON.parse(readFileSync('.astro/autuswing-build.json', 'utf8'));
const server = await createPreviewServer('dist', basePath);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const root = origin + basePath;
let browser;
try {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
  for (const [width, colorScheme, reducedMotion] of [[390, 'dark', 'reduce'], [1440, 'light', 'no-preference']]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme, reducedMotion, serviceWorkers: 'block' });
    page.setDefaultTimeout(4000);
    await page.addInitScript(() => {
      Object.defineProperty(window, 'XSLTProcessor', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'clipboard', { value: {
        async writeText(value) {
          if (value.endsWith('atom.xml')) throw new Error('denied');
          window.copied = value;
        },
      } });
    });
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (!url.startsWith(origin + '/')) return route.abort();
      if (url !== root + 'welcome/') return route.continue();
      const response = await route.fetch();
      const body = (await response.text()).replace(/(<[^>]+class="[^"]*\bprose\b[^"]*"[^>]*>)/,
        '$1<img id="first" width="80" height="80" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="><div style="height:2000px"></div><img id="second" width="80" height="80" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==">');
      return route.fulfill({ response, body });
    });
    await page.goto(root + 'welcome/');
    const open = page.locator('.reader-open');
    const panel = page.locator('#reader-settings');
    await open.click();
    await panel.locator('[name=font]').selectOption('20');
    await panel.locator('[name=spacing]').selectOption('2');
    if (width > 1000) await panel.locator('[name=width]').selectOption('640');
    await panel.locator('.reader-focus').click();
    await page.locator('body.reader-focused').waitFor();
    assert.equal(await page.locator('body > aside:visible,.mobile-header:visible').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (width > 1000) assert.ok((await page.locator('.article-layout').boundingBox()).width <= 640);
    await page.keyboard.press('Escape');
    await page.locator('body:not(.reader-focused)').waitFor();
    await page.evaluate(() => scrollTo(0, 1250));
    await page.waitForTimeout(650);
    await page.goto(root);
    assert.equal(await open.count(), 0);
    const card = page.locator('.card-resume:visible');
    await card.click();
    await page.waitForURL(root + 'welcome/');
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - 1250) < 12);
    await page.goto(root);
    await page.goto(root + 'welcome/');
    const resume = page.locator('.reader-resume');
    await resume.waitFor();
    await page.evaluate(() => { location.hash = 'second'; });
    await resume.waitFor({ state: 'hidden' });
    await page.goBack();
    await resume.waitFor();
    await page.goto(root);
    await page.goto(root + 'welcome/#first');
    assert.equal(await resume.isVisible(), false);
    await page.goto(root);
    await page.goto(root + 'welcome/');
    await resume.waitFor();
    assert.deepEqual(await page.locator('.article .prose').evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.fontSize, style.lineHeight];
    }), ['20px', '40px']);
    await resume.locator('button').first().click();
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - 1250) < 12);
    await open.click();
    await panel.locator('input').uncheck();
    await panel.locator('.reader-reset').click();
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    await page.goto(root);
    await page.goto(root + 'welcome/');
    assert.equal(await resume.isVisible(), false);
    await open.click();
    assert.equal(await panel.locator('input').isChecked(), false);
    assert.equal(await panel.locator('[name=font]').inputValue(), '0');
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    if (width < 600) {
      await page.keyboard.press('[');
      await page.locator('.contents-dialog[open]').waitFor();
      await page.keyboard.press('[');
      await page.locator('.contents-dialog').waitFor({ state: 'hidden' });
    }
    await page.locator('#first[role=button]').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('.image-counter').textContent.startsWith('2 /'));
    await page.keyboard.press('Escape');
    await page.locator('.image-dialog').waitFor({ state: 'hidden' });
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'first');
    await page.keyboard.press('g');
    await page.keyboard.press('a');
    await page.waitForURL(root + 'archives/');
    if (width > 1000) {
      await page.locator('[data-feed-link]:visible').first().click();
      const feed = page.locator('.feed-dialog[open]');
      await feed.locator('div button').first().click();
      assert.equal(await page.evaluate(() => window.copied), root + 'rss.xml');
      await feed.locator('div button').last().click();
      await page.waitForFunction(() => /失败|failed/.test(document.querySelector('.feed-dialog p').textContent));
      await page.keyboard.press('Escape');
      await feed.waitFor({ state: 'hidden' });
    }
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('Blocked'); } });
    });
    await page.goto(root + 'welcome/');
    await open.click();
    await panel.locator('[name=font]').selectOption('22');
    await panel.locator('[role=status]').waitFor();
    assert.equal(await page.locator('.article .prose').evaluate((el) => getComputedStyle(el).fontSize), '22px');
    console.log('PASS', basePath, width, colorScheme, reducedMotion);
    await page.close();
  }
} finally {
  await browser?.close();
  server.close();
}
