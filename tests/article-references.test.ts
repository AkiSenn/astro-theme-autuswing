import test from 'node:test';
import assert from 'node:assert/strict';
import { articleReferences } from '../src/lib/article-references.mjs';

const current = { mode: 'preview', origin: 'https://preview.example', basePath: '/blog/' };
const production = { mode: 'production', origin: 'https://example.com', basePath: '/news/' };
const make = (path: string, html = '', data = {}) => ({ path, title: path, excerpt: 'Preview', html, data });

test('article references resolve local, mounted and canonical URLs and exclude private posts', () => {
  const a = make('/a/', '<a href="../b/#heading">B</a><a href="https://example.com/news/b/?x=1">B again</a><a href="/blog/draft/">Draft</a><a href="/blog/unpublished/">Unpublished</a><a href="/blog/hidden/">Hidden</a><a href="https://other.example/blog/b/">Other</a><a href="#here">Here</a>');
  const b = make('/b/', '');
  const c = make('/c/', '<a href="/blog/b">B</a><a href="/blog/b/">B duplicate</a>');
  const draft = make('/draft/', '<a href="/blog/b/">B</a>', {draft: true});
  const unpublished = make('/unpublished/', '<a href="/blog/b/">B</a>', {published: false});
  const hidden = make('/hidden/', '<a href="/blog/b/">B</a>', {noindex: true});
  const all = [a,b,c,draft,unpublished,hidden];
  const first = articleReferences(all,a,current,production);
  assert.deepEqual(first.links.map(item => item.path), ['/blog/b/','/blog/b/']);
  assert.deepEqual(first.links.map(item => item.excerpt), ['Preview','Preview']);
  const second = articleReferences(all,b,current,production);
  assert.deepEqual(second.backlinks.map(item => item.path), ['/a/','/c/']);
});
