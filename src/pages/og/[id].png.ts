import type { APIRoute, GetStaticPaths } from 'astro';
import { posts, type Post } from '../../lib/content';
import { renderArticleOgPng } from '../../lib/og-image';
import { persistentId } from '../../lib/urls';
import { getDeployment } from '../../lib/deployment.mjs';
import { site, theme } from '../../site.config';

export const getStaticPaths: GetStaticPaths = async () => {
  if (theme.seo.dynamic_og === false) return [];
  const all = await posts();
  return all
    .filter((post) => !post.data.cover && !post.data.password)
    .map((post) => ({
      params: { id: persistentId(post.data) },
      props: { post },
    }));
};

export const GET: APIRoute = async ({ props }) => {
  const { post } = props as { post: Post };
  let siteHost = '';
  try {
    siteHost = new URL(getDeployment().origin).host;
  } catch {}
  const png = await renderArticleOgPng({
    title: post.title,
    excerpt: post.excerpt,
    siteTitle: site.title,
    siteHost,
    author: post.data.author || site.author,
    dateLabel: post.dateLabel,
    minutes: post.minutes,
    words: post.words,
    category: post.categories[0],
    tags: post.tags,
    language: post.lang || site.language,
  });
  return new Response(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
