import fs from 'node:fs/promises';
import path from 'node:path';
import { load } from 'cheerio';
import { parse, walk } from 'css-tree';
import { mountPath, unmountPath } from '../src/lib/deployment.mjs';

// The build contract is private; only published, indexable post routes and their
// rendered assets are exported into the worker. Never include a draft route.
export async function offlineArticles(root, deployment, entries) {
  const result = {};
  const chunks = (await fs.readdir(path.join(root, '_astro')).catch(() => []))
    .filter(file => file.endsWith('.js')).map(file => mountPath('/_astro/' + file, deployment));
  for (const post of entries.filter(p => p.collection === 'posts' && p.published && p.indexable)) {
    const route = new URL(mountPath(post.path, deployment), deployment.origin);
    const logical = post.path.slice(1);
    const page = path.join(root, logical.endsWith('/') ? logical + 'index.html' : logical);
    const $ = load(await fs.readFile(page, 'utf8'));
    const assets = new Set(chunks), external = new Set(), styles = new Set();
    function add(ref, base = route, stylesheet = false) {
      if (!ref || /^(?:data:|blob:|#)/i.test(ref)) return;
      let url;
      try { url = new URL(ref, base); } catch { return; }
      if (!/^https?:$/.test(url.protocol)) return;
      const local = url.origin === deployment.origin && unmountPath(url.pathname, deployment) !== undefined;
      if (!local) { external.add(url.href); return; }
      const key = url.pathname + url.search;
      assets.add(key);
      if (stylesheet) styles.add(key);
    }
    $('link[rel=stylesheet]').each((_, el) => add($(el).attr('href'), route, true));
    $('link[rel=modulepreload],link[rel=preload]').each((_, el) => add($(el).attr('href')));
    $('script[src],img[src]').each((_, el) => add($(el).attr('src')));
    $('video[poster]').each((_, el) => add($(el).attr('poster')));
    $('img[srcset],source[srcset]').each((_, el) => {
      const srcset = $(el).attr('srcset');
      if (!srcset || /^data:/i.test(srcset)) return;
      for (const item of srcset.split(',')) add(item.trim().split(/\s+/)[0]);
    });
    function cssUrls(css, base, context = 'stylesheet') {
      if (!/url\(/i.test(css)) return;
      walk(parse(css, { context, parseCustomProperty: true }), {
        visit: 'Url', enter(node) { add(node.value, base); },
      });
    }
    $('style').each((_, el) => cssUrls($(el).html() || '', route));
    $('[style]').each((_, el) => cssUrls($(el).attr('style') || '', route, 'declarationList'));
    for (const stylesheet of styles) {
      const url = new URL(stylesheet, deployment.origin);
      const local = unmountPath(decodeURI(url.pathname), deployment);
      const css = await fs.readFile(path.join(root, local.slice(1)), 'utf8').catch(() => '');
      cssUrls(css, url);
    }
    result[route.pathname] = { title: post.title, assets: [...assets].sort(), external: external.size };
  }
  return result;
}
