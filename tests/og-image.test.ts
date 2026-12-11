import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { buildArticleOgSvg, renderArticleOgPng, wrapOgText } from '../src/lib/og-image';

test('wrapOgText wraps mixed CJK and English cleanly without breaking Latin words or dangling punctuation', () => {
  const lines = wrapOgText(
    '从 GitHub 到 Cloudflare Workers：用 Astro 7 + AutuSwing 搭建自己的静态博客',
    18,
    3,
  );
  assert.ok(lines.length >= 2 && lines.length <= 3);
  assert.ok(!lines.some((line) => /^[：，。！？]/.test(line)));
  assert.ok(lines.join(' ').includes('Cloudflare'));
});

test('wrapOgText truncates overflow gracefully with ellipsis at maxLines', () => {
  const lines = wrapOgText(
    '这是一篇标题非常非常非常非常长到一定会超过三行显示上限的文章测试标题，用来验证截断逻辑是否平稳自然',
    16,
    2,
  );
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith('…'));
});

test('renderArticleOgPng emits a valid 1200x630 PNG with escaped metadata', async () => {
  const svg = buildArticleOgSvg({
    title: 'Astro 7 & AutuSwing <OG> 卡片生成测试',
    excerpt: '构建时零浏览器自动生成每篇文章专属的 1200×630 分享卡片。',
    siteTitle: '秋千AkiSenn生活笔记',
    siteHost: 'akisenn.com',
    author: 'AkiSenn',
    dateLabel: '2026-12-11',
    minutes: 8,
    words: 2140,
    category: '建站笔记',
    tags: ['Astro', 'AutuSwing', 'Cloudflare'],
    language: 'zh-CN',
  });
  assert.ok(svg.includes('&amp;'));
  assert.ok(svg.includes('&lt;OG&gt;'));

  const png = await renderArticleOgPng({
    title: 'Astro 7 & AutuSwing 分享卡片生成测试',
    excerpt: '构建时零浏览器自动生成每篇文章专属的 1200×630 分享卡片。',
    siteTitle: '秋千AkiSenn生活笔记',
    siteHost: 'akisenn.com',
    author: 'AkiSenn',
    dateLabel: '2026-12-11',
    minutes: 8,
    words: 2140,
    category: '建站笔记',
    tags: ['Astro', 'AutuSwing', 'Cloudflare'],
    language: 'zh-CN',
  });
  const meta = await sharp(png).metadata();
  assert.equal(meta.format, 'png');
  assert.equal(meta.width, 1200);
  assert.equal(meta.height, 630);
  assert.ok(png.length > 5000);
});
