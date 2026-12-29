import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { frontmatter } from '../src/lib/frontmatter.mjs';
import { loadYamlFile } from '../src/lib/config-loader.mjs';

export function markdownFiles(dir) {
  return fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((entry) =>
          entry.isDirectory()
            ? markdownFiles(path.join(dir, entry.name))
            : entry.name.endsWith('.md')
              ? [path.join(dir, entry.name)]
              : [],
        )
    : [];
}

function nextSeriesOrder(metadata, name) {
  let highest = 0;
  for (const { series, series_order: order } of metadata) {
    if (typeof series !== 'string' || series.trim() !== name) continue;
    if (Number.isSafeInteger(order) && order > highest) highest = order;
  }
  if (highest === Number.MAX_SAFE_INTEGER) throw new Error('Series order limit reached');
  return highest + 1;
}

export function createPost({ root, title, template = 'post', series, now = new Date() }) {
  if (!title?.trim()) throw new Error('A nonempty title is required');
  if (!['post', 'tutorial', 'series'].includes(template)) throw new Error('Unknown template');
  if (template === 'series' && !series?.trim())
    throw new Error('Series template requires --series "系列名称"');
  const metadata = markdownFiles(path.join(root, 'content')).map(
    (file) => frontmatter(fs.readFileSync(file, 'utf8')).data,
  );
  const ids = new Set(
    metadata
      .flatMap((data) => [data.id, data.abbrlink])
      .filter((value) => value !== undefined)
      .map((value) => String(value).toLowerCase()),
  );
  const settings = loadYamlFile(path.join(root, 'src/config/theme.yml'));
  const length = Math.max(4, Math.min(20, Number(settings.urls.length) || 6));
  const reserved = new Set(
    'post p posts archives tags categories links about page img assets _astro background 404 offline search rss atom sitemap robots manifest sw'.split(
      ' ',
    ),
  );
  for (const name of fs.readdirSync(path.join(root, 'public'))) reserved.add(name.toLowerCase());
  for (const data of metadata)
    if (data.permalink)
      reserved.add(String(data.permalink).replace(/^\//, '').split('/')[0].toLowerCase());
  let id;
  do {
    id = BigInt('0x' + crypto.randomBytes(16).toString('hex'))
      .toString(36)
      .slice(-length)
      .padStart(length, '0');
  } while (ids.has(id) || reserved.has(id));
  const body = fs.readFileSync(path.join(root, 'templates', `${template}.md`), 'utf8');
  // Keep both the existing title limit and the filesystem's component byte budget.
  const byteLimit = 255 - Buffer.byteLength(`${id}-.md`);
  let name = '';
  for (const char of title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')) {
    if (name.length + char.length > 80 || Buffer.byteLength(name + char) > byteLimit) break;
    name += char;
  }
  name = name.replace(/[. ]+$/, '') || 'post';
  const target = path.join(root, 'content/posts', `${id}-${name}.md`);
  const nameOfSeries = series?.trim();
  const extra = nameOfSeries
    ? `series: ${JSON.stringify(nameOfSeries)}\nseries_order: ${nextSeriesOrder(metadata, nameOfSeries)}\n`
    : '';
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(
    target,
    `---\ntitle: ${JSON.stringify(title.trim())}\ndate: ${JSON.stringify(now.toISOString())}\nid: '${id}'\npermalink: '/${id}/'\ndraft: true\ndescription: ""\ntags: []\ncategories: []\n${extra}---\n\n${body}`,
    { flag: 'wx' },
  );
  return target;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2),
    words = [];
  let template = 'post',
    series;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--template' || args[i] === '--series') {
      const option = args[i],
        value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${option}`);
      if (option === '--template') template = value;
      else series = value;
    } else if (args[i] !== '--') {
      if (args[i].startsWith('--')) throw new Error(`Unknown option: ${args[i]}`);
      words.push(args[i]);
    }
  }
  if (!words.length)
    throw new Error(
      'Usage: npm run new-post -- "标题" [--template post|tutorial|series] [--series "系列名"]',
    );
  const target = createPost({
    root: fileURLToPath(new URL('../', import.meta.url)),
    title: words.join(' '),
    template,
    series,
  });
  console.log(target);
  // Keep stdout usable as a filename for scripts and editor integrations.
  if (process.stderr.isTTY) {
    const id = path.basename(target).split('-')[0];
    console.error('草稿已保存。启动本地预览：npm run dev:drafts');
    console.error(`默认地址：http://127.0.0.1:4322/${id}/ （端口以启动日志为准）`);
    console.error('检查内容（含草稿）：npm run check:content -- --drafts');
  }
}
