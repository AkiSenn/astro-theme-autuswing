export type Bookmark = { path: string; title: string; date: string };
export type Position = { block: number; fraction: number; progress: number };
type Settings = { font: string; spacing: string; width: string; remember: boolean };
export type Data = {
  bookmarks: Bookmark[];
  history: Record<string, Position>;
  settings: Settings | null;
};

export const controls = [
  { id: 'font', values: [0, 15, 16, 17, 18, 19, 20, 22, 24] },
  { id: 'spacing', values: [0, 1.5, 1.65, 1.8, 1.9, 2, 2.2] },
  { id: 'width', values: [0, 640, 720, 800, 880, 960, 1040] },
] as const;

export function valid(saved?: Position): saved is Position {
  return (
    !!saved &&
    Number.isSafeInteger(saved.block) &&
    saved.block >= 0 &&
    Number.isFinite(saved.fraction) &&
    saved.fraction >= 0 &&
    saved.fraction <= 1 &&
    Number.isFinite(saved.progress) &&
    saved.progress > 0 &&
    saved.progress < 1
  );
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('invalid');
}

export function parseBackup(json: string, site: string): Data {
  const data = JSON.parse(json);
  check(data?.format === 'autuswing-reader' && data.version === 1);
  if (data.site !== site) throw new Error('site');
  const { bookmarks, history, settings } = data as Data;
  const base = new URL(site);
  function pathKey(path: string) {
    check(typeof path === 'string' && path.startsWith('/') && !/[?#\\\x00-\x1f]/.test(path));
    const url = new URL(path, base);
    check(
      url.origin === base.origin &&
        url.pathname.startsWith(base.pathname) &&
        !path.startsWith('//') &&
        !path.split('/').some((part) => /^\.{1,2}$/.test(decodeURIComponent(part))),
    );
    return url.pathname;
  }
  check(Array.isArray(bookmarks));
  const seen = new Set<string>();
  const clean = bookmarks.map(({ path, title, date }) => {
    const key = pathKey(path);
    check(!seen.has(key) && typeof title === 'string' && title.trim() && typeof date === 'string');
    seen.add(key);
    return { path, title, date };
  });
  check(history && typeof history === 'object' && !Array.isArray(history));
  const entries = Object.entries(history);
  check(entries.length <= 40);
  const positions = Object.fromEntries(
    entries.map(([path, value]) => {
      check(valid(value) && pathKey(path) === path);
      const { block, fraction, progress } = value;
      return [path, { block, fraction, progress }];
    }),
  );
  if (settings === null) return { bookmarks: clean, history: positions, settings };
  check(typeof settings.remember === 'boolean' && (settings.remember || !entries.length));
  for (const { id, values } of controls) check(values.some((v) => String(v) === settings[id]));
  const { font, spacing, width, remember } = settings;
  return { bookmarks: clean, history: positions, settings: { font, spacing, width, remember } };
}

export function combine(local: Data, incoming: Data): Data {
  const paths = new Set(
    local.bookmarks.map((b) => new URL(b.path, 'https://local.invalid').pathname),
  );
  const added = incoming.bookmarks.filter(
    (b) => !paths.has(new URL(b.path, 'https://local.invalid').pathname),
  );
  const settings =
    local.settings ??
    (Object.keys(local.history).length && incoming.settings?.remember === false
      ? null
      : incoming.settings);
  const room = 40 - Object.keys(local.history).length;
  const extra =
    room && settings?.remember !== false
      ? Object.entries(incoming.history)
          .filter(([path]) => !(path in local.history))
          .slice(-room)
      : [];
  return {
    bookmarks: [...local.bookmarks, ...added],
    history: { ...Object.fromEntries(extra), ...local.history },
    settings,
  };
}

export function writeData(storage: Storage, keys: string[], data: Data) {
  const previous = keys.map((key) => storage.getItem(key));
  const values = [data.bookmarks, data.history, data.settings];
  let written = 0;
  try {
    for (const [i, key] of keys.entries()) {
      if (values[i] === null) storage.removeItem(key);
      else storage.setItem(key, JSON.stringify(values[i]));
      written++;
    }
  } catch (error) {
    while (written) {
      const i = --written;
      const old = previous[i];
      if (old === null) storage.removeItem(keys[i]);
      else storage.setItem(keys[i], old);
    }
    throw error;
  }
}
