import { load } from 'cheerio';
import { mountPath, unmountPath } from './deployment.mjs';

function publicPost(post) {
  return !post.data?.draft && post.data?.published !== false &&
    !post.data?.noindex && !post.data?.password;
}

function routeKey(path) {
  try {
    path = decodeURIComponent(path).replace(/\/index\.html$/, '/');
    return /\.[a-z0-9]+$/i.test(path) || path.endsWith('/') ? path : path + '/';
  } catch { return undefined; }
}

/** Resolve relative and mounted links to public posts, ignoring anchor/query. */
export function articleReferences(all, current, deployment, production = deployment) {
  const publicPosts = all.filter(publicPost);
  const byPath = new Map(publicPosts.map(post => [routeKey(post.path), post]));
  const linksFrom = post => {
    const base = new URL(mountPath(post.path, deployment), deployment.origin);
    const $ = load(post.html || '');
    const results = new Map();
    $('a[href]').each((_, node) => {
      const href = $(node).attr('href');
      if (!href || href.startsWith('#')) return;
      let url;
      try { url = new URL(href, base); } catch { return; }
      if (!/^https?:$/.test(url.protocol)) return;
      // Absolute canonical production links remain valid when previewing
      // a build at a different origin or mount.
      const scope = url.origin === deployment.origin ? deployment : url.origin === production.origin ? production : undefined;
      if (!scope) return;
      const logical = unmountPath(url.pathname, scope);
      if (logical === undefined) return;
      const target = byPath.get(routeKey(logical));
      if (!target || target.path === post.path) return;
      results.set(href, target);
    });
    return results;
  };
  const links = [...linksFrom(current)].map(([href, target]) => ({
    href, path: mountPath(target.path, deployment), title: target.title, excerpt: target.excerpt || '',
  }));
  const backlinks = publicPost(current)
    ? publicPosts.filter(post => post.path !== current.path &&
        [...linksFrom(post).values()].some(target => target.path === current.path))
    : [];
  return { links, backlinks };
}
