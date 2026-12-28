import { combine, parseBackup, writeData, type Data } from '../lib/reading-data';
import { offlineAvailable, offlineRequest } from './offline-reading';

export function initTransfer(panel: HTMLDialogElement, root: string, refresh: () => void) {
  const box = panel.querySelector<HTMLDetailsElement>('.reading-transfer');
  if (!box) return;
  const labels = JSON.parse(box.dataset.labels!) as Record<string, string>;
  const site = location.origin + root;
  const prefix = 'autuswing:reader:' + root;
  const keys = ['autuswing:bookmarks:' + root, prefix + 'history', prefix + 'settings'];
  const file = box.querySelector<HTMLInputElement>('[type=file]')!;
  const preview = box.querySelector<HTMLElement>('.transfer-preview')!;
  const replace = box.querySelector<HTMLInputElement>('[type=checkbox]')!;
  const summary = box.querySelector('output')!;
  const status = box.querySelector<HTMLElement>('.transfer-status')!;
  const apply = box.querySelector<HTMLButtonElement>('.transfer-apply')!;
  let incoming: Data | undefined;
  let reviewed = '';
  let revision = 0;
  function local() {
    const [bookmarks, history, settings] = keys.map((k) => localStorage.getItem(k));
    return {
      format: 'autuswing-reader',
      version: 1,
      site,
      bookmarks: JSON.parse(bookmarks ?? '[]'),
      history: JSON.parse(history ?? '{}'),
      settings: JSON.parse(settings ?? 'null'),
    };
  }
  function reset() {
    revision++;
    incoming = undefined;
    preview.hidden = true;
    replace.checked = false;
    file.value = '';
    status.textContent = '';
    apply.disabled = false;
  }
  function show() {
    if (!incoming) return;
    const current = local();
    reviewed = JSON.stringify(current);
    const result = replace.checked ? incoming : combine(current, incoming);
    const total = (data: Data) => Object.keys(data.history).length;
    const template = replace.checked ? labels.replacing : labels.merging;
    summary.textContent = template
      .replace('{b}', String(incoming.bookmarks.length))
      .replace('{p}', String(total(incoming)))
      .replace('{oldB}', String(current.bookmarks.length))
      .replace('{oldP}', String(total(current)))
      .replace('{newB}', String(result.bookmarks.length))
      .replace('{newP}', String(total(result)))
      .replace(
        '{style}',
        result.settings === null
          ? labels.defaults
          : !replace.checked && current.settings
            ? labels.keep
            : labels.use,
      );
    const titles = incoming.bookmarks
      .slice(0, 3)
      .map((item) => item.title)
      .join(' · ');
    if (titles) {
      const sample = document.createElement('small');
      sample.textContent = titles + (incoming.bookmarks.length > 3 ? ' …' : '');
      summary.append(sample);
    }
    apply.textContent = replace.checked ? labels.replace : labels.merge;
    preview.hidden = false;
  }
  box.querySelector<HTMLButtonElement>('.transfer-export')!.onclick = () => {
    try {
      const backup = local();
      const text = JSON.stringify({ ...backup, exportedAt: new Date().toISOString() }, null, 2);
      parseBackup(text, site);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      a.download =
        'autuswing-' + location.hostname + '-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      status.textContent = labels.failed;
    }
  };
  box.querySelector<HTMLButtonElement>('.transfer-import')!.onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files?.[0];
    reset();
    if (!selected) return;
    const id = revision;
    try {
      const text = await selected.text();
      if (id !== revision) return;
      incoming = parseBackup(text, site);
      show();
      summary.focus();
    } catch (error) {
      if (id === revision)
        status.textContent =
          error instanceof Error && error.message === 'site' ? labels.site : labels.invalid;
    }
  };
  replace.onchange = () => {
    status.textContent = '';
    show();
  };
  apply.onclick = async () => {
    if (!incoming || apply.disabled) return;
    apply.disabled = true;
    const id = revision;
    const source = incoming;
    try {
      const overwrite = replace.checked;
      if (overwrite && offlineAvailable()) {
        const copies = (await offlineRequest('list')).copies || [];
        if (id !== revision || !replace.checked) return;
        const paths = new Set(source.bookmarks.map((b) => new URL(b.path, site).pathname));
        if (copies.some((copy) => !paths.has(copy.path))) {
          status.textContent = labels.offline;
          return;
        }
      }
      const now = local();
      if (reviewed !== JSON.stringify(now)) {
        reset();
        status.textContent = labels.changed;
        return;
      }
      writeData(localStorage, keys, overwrite ? source : combine(now, source));
      reset();
      refresh();
      window.dispatchEvent(new Event('autuswing:import'));
      status.textContent = labels.done;
      status.focus();
    } catch {
      if (id === revision) status.textContent = labels.failed;
    } finally {
      apply.disabled = false;
    }
  };
  box.querySelector<HTMLButtonElement>('.transfer-cancel')!.onclick = () => {
    reset();
    box.querySelector<HTMLButtonElement>('.transfer-import')!.focus();
  };
  panel.addEventListener('close', reset);
  window.addEventListener('storage', (event) => {
    if (incoming && (!event.key || keys.includes(event.key))) {
      reset();
      status.textContent = labels.changed;
    }
  });
}
