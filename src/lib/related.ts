export interface RelatedCandidate {
  path: string;
  title: string;
  date: string;
  dateLabel?: string;
  minutes?: number;
  excerpt?: string;
  tags: string[];
  categories: string[];
  data: {
    series?: string;
    draft?: boolean;
    published?: boolean;
    noindex?: boolean;
    password?: string;
  };
}

function isIndexable(data: RelatedCandidate['data']): boolean {
  return !data.password && data.noindex !== true && data.published !== false && data.draft !== true;
}

export function relatedPosts<T extends RelatedCandidate>(
  all: readonly T[],
  current: T,
  { limit = 4, excludePaths = [] }: { limit?: number; excludePaths?: readonly string[] } = {},
): T[] {
  const currentSeries = current.data.series?.trim().toLowerCase() || '';
  const currentTags = new Set(current.tags.map((tag) => tag.toLowerCase()));
  const currentCategories = new Set(current.categories.map((cat) => cat.toLowerCase()));
  const excluded = new Set(excludePaths);

  const scored = all
    .filter((post) => post.path !== current.path && isIndexable(post.data))
    .map((post) => {
      let score = 0;
      const postSeries = post.data.series?.trim().toLowerCase() || '';
      if (currentSeries && postSeries === currentSeries) score += 10;
      for (const tag of post.tags) {
        if (currentTags.has(tag.toLowerCase())) score += 3;
      }
      for (const cat of post.categories) {
        if (currentCategories.has(cat.toLowerCase())) score += 2;
      }
      return { post, score, adjacent: excluded.has(post.path) };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(a.adjacent) - Number(b.adjacent) ||
        b.post.date.localeCompare(a.post.date) ||
        a.post.path.localeCompare(b.post.path),
    );

  const nonAdjacent = scored.filter((item) => !item.adjacent);
  const pool = nonAdjacent.length >= 2 ? nonAdjacent : scored;
  const relevant = pool.filter((item) => item.score > 0);
  const picked = relevant.length ? relevant.slice(0, limit) : pool.slice(0, Math.min(2, limit));
  return picked.map((item) => item.post);
}
