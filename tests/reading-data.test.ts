import test from 'node:test';
import assert from 'node:assert/strict';
import { combine, parseBackup, writeData, type Data } from '../src/lib/reading-data';

const site = 'https://example.org/blog/';
const item = { path: '/blog/one/', title: '原文', date: '2026-12-28' };
const pos = { block: 2, fraction: 0.1, progress: 0.4 };
const prefs = { font: '18', spacing: '0', width: '0', remember: true };
const local: Data = { bookmarks: [item], history: { [item.path]: pos }, settings: prefs };
const parse = (extra = {}) =>
  parseBackup(
    JSON.stringify({ format: 'autuswing-reader', version: 1, site, ...local, ...extra }),
    site,
  );

test('v1 只读取三类阅读数据', () => {
  assert.deepEqual(parse({ offline: ['x'] }), local);
  assert.throws(() => parse({ version: 2 }));
  assert.throws(() => parse({ site: 'https://example.org/' }));
  assert.throws(() => parseBackup('{broken', site));
});
test('拒绝越界路径、无效进度和不支持的排版', () => {
  for (const path of [
    '//evil.example/',
    '/other/',
    '/blog/../escape',
    '/blog/a#part',
    'javascript:alert(1)',
  ])
    assert.throws(() => parse({ bookmarks: [{ ...item, path }] }));
  assert.throws(() => parse({ history: { [item.path]: { ...pos, progress: 2 } } }));
  assert.throws(() => parse({ settings: { ...prefs, font: '77' } }));
});
test('同篇保留本机记录，新增条目和排版可迁移', () => {
  const extra = { ...item, path: '/blog/two/' };
  const imported = parse({
    bookmarks: [{ ...item, title: 'incoming' }, extra],
    settings: { ...prefs, font: '20' },
    history: { [item.path]: { ...pos, progress: 0.99 }, [extra.path]: pos },
  });
  assert.deepEqual(combine(local, imported), {
    bookmarks: [item, extra],
    settings: prefs,
    history: { [item.path]: pos, [extra.path]: pos },
  });
  assert.deepEqual(combine({ bookmarks: [], history: {}, settings: null }, imported), imported);
});
test('不挤掉已有的 40 篇，不重新开启已关闭的进度记录', () => {
  const history = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ['/blog/' + i, pos]));
  assert.deepEqual(combine({ ...local, history }, local).history, history);
  assert.deepEqual(
    combine({ ...local, history: {}, settings: { ...prefs, remember: false } }, local).history,
    {},
  );
});
test('写入失败后还原已写键', () => {
  const values = new Map([['books', 'before']]);
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    removeItem: (k: string) => values.delete(k),
    setItem(k: string, v: string) {
      if (k === 'settings') throw Error('quota');
      values.set(k, v);
    },
  };
  assert.throws(() =>
    writeData(storage as unknown as Storage, ['books', 'history', 'settings'], local),
  );
  assert.deepEqual([...values], [['books', 'before']]);
});
