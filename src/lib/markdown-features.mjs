import fs from 'node:fs/promises';
import { imageMetadata } from 'astro/assets/utils';
import { publicAssetFile } from './image-url.mjs';
import { siteIdentity } from './site-identity.mjs';

// Reuse Astro's metadata decoder. Never fetch remote images or rewrite old URLs.
const imageCache = new Map();
export async function localImageDimensions(src) {
  if (typeof src !== 'string' || !src.startsWith('/') || src.startsWith('//')) return;
  const pathname = src.split(/[?#]/, 1)[0];
  const file = publicAssetFile(pathname);
  if (!file) return;
  const stat = await fs.stat(file).catch(() => undefined);
  if (!stat?.isFile()) return;
  const key = `${file}:${stat.size}:${stat.mtimeMs}`;
  if (!imageCache.has(key)) imageCache.set(key, imageMetadata(await fs.readFile(file), src));
  return imageCache.get(key);
}

function inRanges(spec, line) {
  return spec?.split(',').some((part) => {
    const [start, end = start] = part.trim().split('-').map(Number);
    return Number.isInteger(start) && Number.isInteger(end) && start <= line && line <= end;
  });
}

// Shiki already exposes metadata and line hooks; no second highlighter is needed.
export function codeMetadata() {
  return {
    name: 'autuswing-code-metadata',
    pre(node) {
      const meta = this.options.meta?.__raw || '';
      const name = meta.match(/(?:^|\s)(?:title|file|filename)=("[^"]*"|'[^']*'|[^\s{}]+)/)?.[1];
      if (name) node.properties['data-filename'] = name.replace(/^(["'])(.*)\1$/, '$2');
    },
    line(node, line) {
      const meta = this.options.meta?.__raw || '';
      const specs = [
        ['code-line-highlight', meta.match(/(?:^|\s)\{([\d,\s-]+)\}/)?.[1]],
        ['code-line-add', meta.match(/\badd=\{([\d,\s-]+)\}/)?.[1]],
        ['code-line-delete', meta.match(/\bdel=\{([\d,\s-]+)\}/)?.[1]],
      ];
      for (const [name, spec] of specs) if (inRanges(spec, line)) this.addClassToHast(node, name);
    },
  };
}

const calloutIcons = {
  note: '<svg class="admonition-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/></svg>',
  tip: '<svg class="admonition-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2.3h6c0-1.1.4-1.8 1-2.3A7 7 0 0 0 12 2z"/></svg>',
  important: '<svg class="admonition-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 8v4M12 16h.01"/></svg>',
  warning: '<svg class="admonition-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
  caution: '<svg class="admonition-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><path d="M12 8v4M12 16h.01"/></svg>',
};

export function writingBlocks() {
  const isEn = String(siteIdentity.language || '').toLowerCase().startsWith('en');
  const labels = isEn
    ? { NOTE: 'Note', TIP: 'Tip', IMPORTANT: 'Important', WARNING: 'Warning', CAUTION: 'Caution' }
    : { NOTE: '说明', TIP: '提示', IMPORTANT: '重要', WARNING: '注意', CAUTION: '警告' };
  return (tree) => {
    function visit(node) {
      if (node.type === 'blockquote') {
        const firstParagraph = node.children?.[0];
        const first = firstParagraph?.type === 'paragraph' ? firstParagraph.children?.[0] : null;
        const match =
          first?.type === 'text' &&
          first.value.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+([^\n]+))?(?:\r?\n|$)/i);
        if (match) {
          const kindKey = match[1].toUpperCase();
          const kind = kindKey.toLowerCase();
          const title = (match[2] || '').trim() || labels[kindKey];
          node.data ||= {};
          node.data.hProperties = {
            ...node.data.hProperties,
            className: ['admonition', `admonition-${kind}`],
            'data-kind': kind,
          };
          first.value = first.value.slice(match[0].length);
          if (!first.value) firstParagraph.children.shift();
          if (firstParagraph.children[0]?.type === 'break') firstParagraph.children.shift();
          if (!firstParagraph.children.length) node.children.shift();
          node.children.unshift({
            type: 'paragraph',
            data: { hProperties: { className: ['admonition-title'] } },
            children: [
              { type: 'html', value: calloutIcons[kind] },
              { type: 'text', value: title },
            ],
          });
        }
      }
      for (const child of node.children || []) visit(child);
    }
    visit(tree);
  };
}
