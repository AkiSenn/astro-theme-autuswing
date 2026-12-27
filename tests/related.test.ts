import test from 'node:test';
import assert from 'node:assert/strict';
import { relatedPosts, type RelatedCandidate } from '../src/lib/related';

function post(overrides: Partial<RelatedCandidate> & { path: string; title: string }): RelatedCandidate {
  return {
    date: '2026-12-01T00:00:00.000Z',
    tags: [],
    categories: [],
    data: {},
    ...overrides,
  };
}

test('relatedPosts prioritizes same series, then shared tags, then shared categories, excluding drafts/noindex', () => {
  const current = post({
    path: '/cur/',
    title: 'Current',
    tags: ['Astro', 'Cloudflare'],
    categories: ['Web'],
    data: { series: 'Build' },
  });
  const all = [
    current,
    post({ path: '/cat/', title: 'Cat Only', categories: ['Web'], date: '2026-12-10T00:00:00.000Z' }),
    post({ path: '/tags/', title: 'Two Tags', tags: ['astro', 'cloudflare'], date: '2026-12-02T00:00:00.000Z' }),
    post({ path: '/series/', title: 'Same Series', data: { series: 'Build' }, date: '2026-11-01T00:00:00.000Z' }),
    post({ path: '/hidden/', title: 'Hidden', tags: ['Astro'], data: { series: 'Build', noindex: true } }),
    post({ path: '/unpublished/', title: 'Unpublished', tags: ['Astro'], data: { series: 'Build', published: false } }),
    post({ path: '/draft/', title: 'Draft', data: { series: 'Build', draft: true } }),
    post({ path: '/locked/', title: 'Locked', tags: ['Astro'], data: { password: 'secret' } }),
  ];

  const picked = relatedPosts(all, current, { limit: 3 });
  assert.deepEqual(
    picked.map((p) => p.path),
    ['/series/', '/tags/', '/cat/'],
  );
});

test('relatedPosts avoids adjacent prev/next when enough alternatives exist, and falls back smoothly on small blogs', () => {
  const current = post({ path: '/b/', title: 'B', tags: ['Astro'] });
  const small = [
    post({ path: '/a/', title: 'A', tags: ['Astro'], date: '2026-12-03T00:00:00.000Z' }),
    current,
    post({ path: '/c/', title: 'C', tags: ['Astro'], date: '2026-12-01T00:00:00.000Z' }),
  ];
  const smallPicked = relatedPosts(small, current, { excludePaths: ['/a/', '/c/'] });
  assert.deepEqual(
    smallPicked.map((p) => p.path),
    ['/a/', '/c/'],
  );

  const larger = [
    ...small,
    post({ path: '/d/', title: 'D', tags: ['Astro'], date: '2026-12-04T00:00:00.000Z' }),
    post({ path: '/e/', title: 'E', tags: ['Astro'], date: '2026-12-02T00:00:00.000Z' }),
  ];
  const largerPicked = relatedPosts(larger, current, { excludePaths: ['/a/', '/c/'], limit: 2 });
  assert.deepEqual(
    largerPicked.map((p) => p.path),
    ['/d/', '/e/'],
  );
});
