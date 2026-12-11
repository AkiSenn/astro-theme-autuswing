import sharp from 'sharp';
import { persistentId } from './urls';
import type { Post } from './content';

export interface ArticleOgInput {
  title: string;
  excerpt?: string;
  siteTitle: string;
  siteHost: string;
  author: string;
  dateLabel: string;
  minutes: number;
  words: number;
  category?: string;
  tags?: string[];
  language?: string;
}

const CLOSING_PUNCT = /^[，。！？、；：》」』】）.,!?;:\])]/;
const OPENING_PUNCT = /[（《「『【(\[]$/;

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function charUnits(char: string): number {
  const code = char.codePointAt(0) ?? 0;
  if (
    (code >= 0x2e80 && code <= 0x9fff) ||
    (code >= 0xac00 && code <= 0xd7af) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xffef) ||
    code >= 0x1f000
  ) {
    return 1;
  }
  if (char === ' ') return 0.32;
  if (/[A-Z]/.test(char)) return 0.66;
  if (/[ilI1.,:;'`|!]/u.test(char)) return 0.34;
  if (/[mwMW@%#&]/u.test(char)) return 0.82;
  return 0.56;
}

export function visualUnits(text: string): number {
  let total = 0;
  for (const ch of text) total += charUnits(ch);
  return total;
}

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  const clean = text.replace(/\s+/g, ' ').trim();
  let ascii = '';
  const flushAscii = () => {
    if (!ascii) return;
    tokens.push(ascii);
    ascii = '';
  };
  for (const ch of clean) {
    if (ch === ' ') {
      flushAscii();
      tokens.push(' ');
    } else if (/^[A-Za-z0-9._:/+-]$/.test(ch)) {
      ascii += ch;
    } else {
      flushAscii();
      tokens.push(ch);
    }
  }
  flushAscii();
  return tokens;
}

function trimWithEllipsis(line: string, maxUnits: number): string {
  const chars = [...line.trimEnd()];
  while (chars.length > 1 && visualUnits(chars.join('')) + 1 > maxUnits) {
    chars.pop();
  }
  return chars.join('').replace(/[\s,.;:，。、；：]+$/, '') + '…';
}

export function wrapOgText(text: string, maxUnits: number, maxLines: number): string[] {
  const tokens = tokenize(text);
  if (!tokens.length) return [];

  const lines: string[] = [];
  let current = '';
  let currentUnits = 0;
  let truncated = false;

  const pushLine = () => {
    lines.push(current.trim());
    current = '';
    currentUnits = 0;
  };

  for (let i = 0; i < tokens.length; i++) {
    let token = tokens[i];
    if (token === ' ' && !current) continue;
    const units = visualUnits(token);

    if (currentUnits + units <= maxUnits) {
      current += token;
      currentUnits += units;
      continue;
    }

    // Keep closing punctuation attached to previous line when barely over.
    if (CLOSING_PUNCT.test(token) && currentUnits + units <= maxUnits + 0.85) {
      current += token;
      currentUnits += units;
      continue;
    }

    if (lines.length + 1 >= maxLines) {
      if (current && currentUnits + units > maxUnits) {
        current = trimWithEllipsis(current, maxUnits);
      } else {
        current = trimWithEllipsis(current + token, maxUnits);
      }
      truncated = true;
      break;
    }

    if (current) {
      // Avoid leaving a dangling opening bracket at end of line.
      if (OPENING_PUNCT.test(current) && current.length > 1) {
        const last = current.slice(-1);
        current = current.slice(0, -1);
        pushLine();
        token = last + token;
      } else {
        pushLine();
      }
    }

    if (token === ' ') continue;

    // Split a single overly long Latin/URL token cleanly across lines.
    if (visualUnits(token) > maxUnits) {
      for (const ch of token) {
        const u = charUnits(ch);
        if (currentUnits + u > maxUnits) {
          if (lines.length + 1 >= maxLines) {
            current = trimWithEllipsis(current, maxUnits);
            truncated = true;
            break;
          }
          pushLine();
        }
        current += ch;
        currentUnits += u;
      }
      if (truncated) break;
    } else {
      current = token;
      currentUnits = visualUnits(token);
    }
  }

  if (current.trim()) lines.push(current.trim());
  return lines.slice(0, maxLines);
}

export function articleOgPath(post: Pick<Post, 'data'>): string {
  return `/og/${persistentId(post.data)}.png`;
}

export function buildArticleOgSvg(input: ArticleOgInput): string {
  const isEn = (input.language || '').toLowerCase().startsWith('en');
  const fontStack =
    "'Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', 'Source Han Sans SC', 'Hiragino Sans GB', 'WenQuanYi Micro Hei', 'Segoe UI', 'DejaVu Sans', sans-serif";

  const titleUnits = visualUnits(input.title);
  const titleSize = titleUnits <= 16 ? 54 : titleUnits <= 34 ? 46 : 40;
  const titleLineHeight = titleUnits <= 16 ? 72 : titleUnits <= 34 ? 64 : 56;
  const titleMaxUnits = titleUnits <= 16 ? 17.5 : titleUnits <= 34 ? 20.5 : 23.5;
  const titleLines = wrapOgText(input.title, titleMaxUnits, 3);

  const showExcerpt = Boolean(input.excerpt?.trim()) && titleLines.length <= 2;
  const excerptLines = showExcerpt ? wrapOgText(input.excerpt!.trim(), 44, 2) : [];

  const titleStartY = titleLines.length === 1 ? 252 : titleLines.length === 2 ? 228 : 216;
  const excerptStartY = titleStartY + titleLines.length * titleLineHeight + 22;

  const readingMeta = isEn
    ? `${input.minutes} min read · ${input.words.toLocaleString('en-US')} words`
    : `约 ${input.minutes} 分钟 · ${input.words.toLocaleString('en-US')} 字`;
  const footerMeta = [input.author, input.dateLabel, readingMeta].filter(Boolean).join('   ·   ');

  const categoryLabel = (input.category || (isEn ? 'ARTICLE' : '文章笔记')).slice(0, 18);
  const catWidth = Math.max(92, Math.round(visualUnits(categoryLabel) * 18 + 38));
  const catX = 1116 - catWidth;

  const tags = (input.tags || []).slice(0, 3);
  const tagNodes: string[] = [];
  let cursorRight = 1116;
  const minTagLeft = 690;
  for (let idx = tags.length - 1; idx >= 0; idx--) {
    const label = '#' + tags[idx].slice(0, 14);
    const width = Math.round(visualUnits(label) * 16.5 + 30);
    const x = cursorRight - width;
    if (x < minTagLeft) continue;
    tagNodes.unshift(
      `<g transform="translate(${x} 508)">` +
        `<rect width="${width}" height="34" rx="17" fill="#eef3ec" stroke="#d5dfd2" stroke-width="1"/>` +
        `<text x="${(width / 2).toFixed(1)}" y="22.5" text-anchor="middle" font-family="${fontStack}" font-size="16" font-weight="600" fill="#3f5b48">${escapeXml(label)}</text>` +
        `</g>`,
    );
    cursorRight = x - 10;
  }

  const brandLine = input.siteHost ? `${input.siteTitle}  ·  ${input.siteHost}` : input.siteTitle;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f7f5ef"/>
      <stop offset="55%" stop-color="#f2f4ec"/>
      <stop offset="100%" stop-color="#e8efe5"/>
    </linearGradient>
    <linearGradient id="accentBar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#2f4d3d"/>
      <stop offset="55%" stop-color="#4c6855"/>
      <stop offset="100%" stop-color="#8ba687"/>
    </linearGradient>
    <linearGradient id="wing" x1="0" y1="1" x2="1" y2="0">
      <stop stop-color="#20372e"/>
      <stop offset="1" stop-color="#536f53"/>
    </linearGradient>
    <linearGradient id="page" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#536f53"/>
      <stop offset="1" stop-color="#becbb0"/>
    </linearGradient>
    <clipPath id="cardClip">
      <rect x="40" y="40" width="1120" height="550" rx="28"/>
    </clipPath>
  </defs>

  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1070" cy="90" r="240" fill="#dbe6d6" fill-opacity="0.45"/>
  <circle cx="130" cy="560" r="210" fill="#ede4cc" fill-opacity="0.5"/>

  <rect x="40" y="40" width="1120" height="550" rx="28" fill="#fdfcf9" stroke="#d8ded4" stroke-width="1.5"/>
  <g clip-path="url(#cardClip)">
    <circle cx="1065" cy="185" r="190" fill="#eef4eb" fill-opacity="0.55"/>
    <rect x="40" y="40" width="1120" height="8" fill="url(#accentBar)"/>
  </g>

  <!-- Official AutuSwing emblem -->
  <g transform="translate(82 80) scale(0.112)">
    <path fill="#20372e" fill-rule="evenodd" d="M211 43h64c11 0 18 5 23 18l148 355c10 25 18 34 40 39v9H352v-9c28-3 32-11 22-36l-38-94H171l-38 92c-10 25-5 35 25 38v9H38v-9c26-5 37-18 49-46L225 90c10-25 8-34-14-38z M254 132l-72 172h145z"/>
    <g fill="none" stroke="#20372e" stroke-linecap="round">
      <path d="M231 287l-17 117M330 312l-24 108" stroke-width="5"/>
      <path d="M192 402q49 61 122 20" stroke-width="15"/>
    </g>
    <path fill="url(#wing)" d="M44 453c38-12 52-46 71-93 31-78 91-142 171-150 71-7 146 13 192-77-4 71-40 122-102 131-54 8-90-21-145-11-62 10-99 70-113 123-12 43-12 67 9 79z"/>
    <path fill="url(#page)" d="M182 282c60-43 104-33 158-17 48 14 93 7 129-43-19 67-65 107-117 100-58-7-92-54-170-40z"/>
    <path fill="#becbb0" d="M255 288c40 10 67 38 108 39 27 1 49-7 72-24-32 41-64 51-100 36-29-12-48-35-80-51z"/>
    <path fill="#536f53" d="M393 65c5 26 14 35 39 40-25 5-34 14-39 40-5-26-14-35-39-40 25-5 34-14 39-40z"/>
  </g>

  <text x="152" y="117" font-family="${fontStack}" font-size="22" font-weight="600" fill="#3a5242">${escapeXml(brandLine)}</text>

  <g transform="translate(${catX} 90)">
    <rect width="${catWidth}" height="38" rx="19" fill="#e5ecdf"/>
    <text x="${(catWidth / 2).toFixed(1)}" y="25" text-anchor="middle" font-family="${fontStack}" font-size="18" font-weight="600" fill="#2c4737">${escapeXml(categoryLabel)}</text>
  </g>

  ${titleLines
    .map(
      (line, index) =>
        `<text x="86" y="${titleStartY + index * titleLineHeight}" font-family="${fontStack}" font-size="${titleSize}" font-weight="700" fill="#1e2d24">${escapeXml(line)}</text>`,
    )
    .join('\n  ')}

  ${excerptLines
    .map(
      (line, index) =>
        `<text x="86" y="${excerptStartY + index * 34}" font-family="${fontStack}" font-size="22" font-weight="400" fill="#5d6b60">${escapeXml(line)}</text>`,
    )
    .join('\n  ')}

  <line x1="86" y1="482" x2="1114" y2="482" stroke="#e2e6dd" stroke-width="1.5"/>

  <text x="86" y="532" font-family="${fontStack}" font-size="20" font-weight="500" fill="#506055">${escapeXml(footerMeta)}</text>

  ${tagNodes.join('\n  ')}
</svg>`;
}

export async function renderArticleOgPng(input: ArticleOgInput): Promise<Buffer> {
  const svg = buildArticleOgSvg(input);
  return sharp(Buffer.from(svg, 'utf8')).png({ compressionLevel: 9 }).toBuffer();
}
