export type SearchItem = {
  title: string;
  url: string;
  tags: string[];
  categories: string[];
  excerpt: string;
  content: string;
  anchors?: [number, number, string, boolean][];
};
export const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase();
type Passage = { text: string; normal: string; id: string; heading: boolean };
type Match = { item: SearchItem; terms: string[]; score: number; passage?: Passage };

const prepared = new WeakMap<
  SearchItem,
  {
    title: string;
    tags: string;
    content: string;
    body: string;
    passages: Passage[];
  }
>();

function index(item: SearchItem) {
  let value = prepared.get(item);
  if (!value) {
    const content = normalize(item.content);
    value = {
      title: normalize(item.title),
      tags: normalize([...item.tags, ...item.categories].join(' ')),
      content,
      body: content + ' ' + normalize(item.excerpt),
      passages: (item.anchors || []).map(([start, end, id, heading]) => ({
        text: item.content.slice(start, end),
        normal: normalize(item.content.slice(start, end)),
        id,
        heading,
      })),
    };
    prepared.set(item, value);
  }
  return value;
}

const queryTerms = (query: string) => [
  ...new Set(normalize(query).trim().split(/\s+/).filter(Boolean)),
];

function alternatives(term: string) {
  // Keep commands and punctuation literal. Only relax a missing Chinese phrase.
  if (/^[\u3400-\u9fff]{4,16}$/.test(term)) {
    return Array.from({ length: term.length - 3 }, (_, i) => [
      term.slice(0, i + 2),
      term.slice(i + 2),
    ]).sort(
      ([a], [b]) => Math.abs(a.length * 2 - term.length) - Math.abs(b.length * 2 - term.length),
    );
  }
  if (
    /^[a-z0-9\u3400-\u9fff]+$/.test(term) &&
    /[\u3400-\u9fff]/.test(term) &&
    /[a-z0-9]/.test(term)
  )
    return [term.match(/[a-z0-9]+|[\u3400-\u9fff]+/g)!];
  return [];
}

function closestHits(text: string, terms: string[]) {
  const positions = terms.map((term) => text.indexOf(term));
  if (!positions.length || positions.includes(-1)) return;
  let best = { start: positions[0], width: Infinity, term: terms[0] };
  while (true) {
    const start = Math.min(...positions);
    const first = positions.indexOf(start);
    const end = Math.max(...positions.map((at, i) => at + terms[i].length));
    if (end - start < best.width) best = { start, width: end - start, term: terms[first] };
    if (terms.length === 1) break;
    positions[first] = text.indexOf(terms[first], start + 1);
    if (positions[first] < 0) break;
  }
  return best;
}

export function searchMatches(items: SearchItem[], query: string, limit = 30) {
  const words = queryTerms(query);
  if (!words.length) return [];
  const choices = words.map(alternatives);
  const phrase = words.join(' ');
  const results: Match[] = [];
  articles: for (const item of items) {
    const { title, tags, body, content, passages } = index(item);
    const weight = (term: string) =>
      (title.includes(term) ? 12 : 0) +
      (tags.includes(term) ? 6 : 0) +
      (body.includes(term) ? 1 : 0);
    const terms: string[] = [];
    let score = 0;
    for (const [i, word] of words.entries()) {
      const exact = weight(word);
      if (exact) {
        terms.push(word);
        score += exact;
      } else {
        const split = choices[i].find((parts) => parts.every(weight));
        if (!split) continue articles;
        terms.push(...split);
        score += 0.5;
      }
    }
    const unique = [...new Set(terms)];
    let passage: Passage | undefined;
    let best = 0;
    // The index inserts spaces between blocks. A phrase spanning two blocks
    // must not disqualify a paragraph containing all the search terms.
    const whole = content.includes(phrase) &&
      (words.length === 1 || !passages.length || passages.some((part) => part.normal.includes(phrase)));
    for (const part of passages) {
      const text = part.normal;
      if (whole && !text.includes(phrase)) continue;
      const hits = closestHits(text, unique);
      if (!hits) continue;
      const rank = (part.heading ? 1 : 0) + 1 / hits.width;
      if (rank > best) {
        passage = part;
        best = rank;
      }
    }
    const bonus = title.includes(phrase) ? 3 : whole ? 1 : passage ? 0.25 : 0;
    results.push({ item, terms: unique, score: score + bonus, passage });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function search(items: SearchItem[], query: string, limit = 30) {
  return searchMatches(items, query, limit).map(({ item }) => item);
}

export function matchPreview(match: Match, length = 140) {
  const { item, passage, terms } = match;
  const text = passage?.text || item.content;
  const content = passage?.normal || index(item).content;
  const size = Math.max(1, Math.floor(length));
  // Preview the phrase that selected this paragraph, even if an earlier
  // occurrence in reverse order would form a shorter window.
  const phrase = terms.join(' ');
  const hits = closestHits(
    content,
    passage && terms.length > 1 && content.includes(phrase)
      ? [phrase]
      : terms.filter((term) => content.includes(term)),
  );
  if (!hits) return (item.excerpt || text).slice(0, size);
  const { start: anchor, term: anchorTerm, width } = hits;
  const before = Math.floor(Math.min(size / 3, width <= size ? size - width : size / 3));
  let low = Math.min(anchor, text.length);
  const around = (position: number) =>
    text.slice(Math.max(0, position - before), Math.max(0, position - before) + size);
  // 常见文本只规范化短窗口；连字等造成位置偏移时才回查原文，不保存全文逐字映射。
  if (!normalize(around(low)).includes(anchorTerm)) {
    low = 0;
    let high = text.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (normalize(text.slice(0, middle)).length < anchor) low = middle + 1;
      else high = middle;
    }
  }
  let start = Math.max(0, low - before),
    end = Math.min(text.length, start + size);
  if (start > 0 && /[\uDC00-\uDFFF]/.test(text[start])) start--;
  if (end < text.length && /[\uDC00-\uDFFF]/.test(text[end])) end++;
  return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

export function searchExcerpt(item: SearchItem, query: string, length = 140) {
  const match = searchMatches([item], query)[0] || { item, terms: queryTerms(query), score: 0 };
  return matchPreview(match, length);
}
