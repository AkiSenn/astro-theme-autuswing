import { chromium, webkit, expect } from '@playwright/test';
import { createPreviewServer } from '../scripts/preview.mjs';
import { readFileSync } from 'node:fs';
const { basePath } = JSON.parse(readFileSync('.astro/autuswing-build.json', 'utf8'));
const server = await createPreviewServer('dist', basePath);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const root = origin + basePath;
const article = origin + JSON.parse(readFileSync('dist/search.json', 'utf8'))[0].url;
const mobile = process.argv[2] === 'webkit';
const browser = await (mobile ? webkit : chromium).launch(mobile ? {} : { channel: 'msedge' });
try {
  async function device(width) {
    const p = await browser.newPage({
      viewport: { width, height: 640 },
      hasTouch: true,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    p.setDefaultTimeout(15000);
    await p.route('**/*', (r) => (r.request().url().startsWith(root) ? r.continue() : r.abort()));
    return p;
  }
  const a = await device(390);
  await a.goto(article);
  await a.tap('.bookmark-toggle');
  await a.tap('.reader-open');
  await a.selectOption('#reader-settings [name=font]', '20');
  await a.tap('#reader-settings header button');
  await a.evaluate(() => scrollTo(0, 1450));
  await a.waitForTimeout(700);
  await a.goto(root);
  await a.tap('.bookmark-open');
  await a.tap('.reading-transfer summary');
  const [file] = await Promise.all([a.waitForEvent('download'), a.tap('.transfer-export')]);
  const backup = JSON.parse(readFileSync(await file.path(), 'utf8'));
  expect(backup.bookmarks).toHaveLength(1);
  expect(backup.settings.font).toBe('20');
  expect(backup.site).toBe(root);
  expect(backup.version).toBe(1);
  const b = await device(320);
  await b.goto(root);
  await b.tap('.bookmark-open');
  await b.tap('.reading-transfer summary');
  const load = async (data) => {
    const [picker] = await Promise.all([b.waitForEvent('filechooser'), b.tap('.transfer-import')]);
    await picker.setFiles({
      name: 'reader.json',
      mimeType: 'application/json',
      buffer: Buffer.from(data),
    });
  };
  const panel = b.locator('.transfer-preview');
  const status = b.locator('.transfer-status');
  await load('{broken');
  await expect(status).toBeVisible();
  await expect(panel).toBeHidden();
  await load(JSON.stringify({ ...backup, site: root + 'different/' }));
  await expect(status).toBeVisible();
  await expect(panel).toBeHidden();
  await load(JSON.stringify(backup));
  await expect(panel).toBeVisible();
  await expect(panel.locator('output')).toContainText(backup.bookmarks[0].title);
  await expect(b.locator('.bookmark-empty')).toBeVisible();
  await expect(panel.locator('input')).not.toBeChecked();
  await b.tap('.transfer-apply');
  await expect(b.locator('#bookmarks li')).toHaveCount(1);
  await expect(status).toBeVisible();
  expect(await b.locator('#bookmarks').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await b.tap('#bookmarks header button');
  if (Object.keys(backup.history).length) {
    await b.tap('.card-resume:visible');
    await b.waitForURL(article);
    await expect.poll(() => b.evaluate(() => scrollY)).toBeGreaterThan(500);
  } else await b.goto(article);
  await expect(b.locator('.bookmark-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(b.locator('#reader-settings [name=font]')).toHaveValue('20');
  await b.tap('.bookmark-open');
  if (!(await b.locator('.transfer-import').isVisible())) await b.tap('.reading-transfer summary');
  backup.settings.font = '16';
  backup.bookmarks[0].title = 'Imported title';
  await load(JSON.stringify(backup));
  await b.tap('.transfer-apply');
  await expect(b.locator('#bookmarks li a')).not.toContainText('Imported title');
  await expect(b.locator('#reader-settings [name=font]')).toHaveValue('20');
  await load(JSON.stringify(backup));
  await expect(panel.locator('input')).not.toBeChecked();
  await panel.locator('input').check();
  await b.tap('.transfer-apply');
  await expect(b.locator('#bookmarks li a')).toContainText('Imported title');
  await expect(b.locator('#reader-settings [name=font]')).toHaveValue('16');
  await b.reload();
  await expect(b.locator('#reader-settings [name=font]')).toHaveValue('16');
  console.log(
    'PASS',
    mobile ? 'WebKit' : 'Edge',
    article,
    'positions',
    Object.keys(backup.history).length,
  );
} finally {
  await browser.close();
  server.close();
}
