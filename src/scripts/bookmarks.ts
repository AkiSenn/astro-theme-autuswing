import { client, toast } from './helpers';
import { openDialog, closeDialog, restoreDialogFocus } from './dialogs';
import { offlineAvailable, offlineRequest } from './offline-reading';

import type { Bookmark } from '../lib/reading-data';
import { initTransfer } from './reading-transfer';

export function initBookmarks() {
  const opener = document.querySelector<HTMLButtonElement>('.bookmark-open');
  const dialog = document.querySelector<HTMLDialogElement>('#bookmarks');
  if (!opener || !dialog) return;
  const panel = dialog;
  const toggle = document.querySelector<HTMLButtonElement>('.bookmark-toggle');
  const current = toggle?.dataset;
  const count = opener.querySelector('span')!;
  const close = panel.querySelector('button')!;
  const list = panel.querySelector('ul')!;
  const status = panel.querySelector<HTMLElement>('[role=status]')!;
  const empty = panel.querySelector<HTMLElement>('.bookmark-empty')!;
  const key = 'autuswing:bookmarks:' + client().root;
  const labels = client().labels as Record<string, string>;
  const hint = panel.querySelector<HTMLElement>('.offline-bookmark-hint');
  let available = new Set<string>(), downloaded = new Map<string, number>();
  const pending = new Set<string>();
  let offlineLoaded = false;
  let offlineRevision = 0;
  let announcedCopy: string | undefined;
  const pathKey = (path: string) => new URL(path, location.origin).pathname;
  function announce(message: string, copy?: string) {
    announcedCopy = copy;
    status.hidden = false;
    status.textContent = message;
    if (!panel.open) toast(message);
  }
  async function syncOffline() {
    const revision = ++offlineRevision;
    const result = offlineAvailable() ? await offlineRequest('list').catch(() => undefined) : undefined;
    // A delayed list must not overwrite a newer refresh or a completed download/removal.
    if (revision !== offlineRevision) return;
    offlineLoaded = !!result;
    if (result) {
      available = new Set(result.available || []);
      downloaded = new Map((result.copies || []).map(copy => [copy.path, copy.external]));
    }
    // Keep the last known copies for deletion checks, but hide unverified availability.
    if (announcedCopy && (!offlineLoaded || !downloaded.has(announcedCopy))) {
      status.hidden = true;
      announcedCopy = undefined;
    }
    list.querySelectorAll<HTMLButtonElement>('.bookmark-download').forEach(renderOfflineButton);
    if (hint) hint.hidden = !offlineLoaded || !available.size;
  }
  function renderOfflineButton(button: HTMLButtonElement) {
    const path = button.dataset.path!;
    button.hidden = !offlineLoaded || !available.has(path);
    if (button.parentElement) button.parentElement.hidden = button.hidden;
    button.disabled = pending.has(path);
    const saved = downloaded.has(path);
    button.textContent = pending.has(path)
      ? labels.offline_reading_saving
      : saved ? labels.offline_reading_remove : labels.offline_reading_download;
    button.setAttribute('aria-label', button.textContent + ' · ' + button.dataset.title);
    const state = button.parentElement?.querySelector<HTMLElement>('.bookmark-offline-state');
    if (state) {
      state.hidden = !offlineLoaded || !saved;
      state.textContent = downloaded.get(path) ? labels.offline_reading_partial : labels.offline_reading_saved;
    }
  }
  async function toggleOffline(button: HTMLButtonElement) {
    const path = button.dataset.path!;
    const deleting = downloaded.has(path);
    if (pending.has(path)) return;
    pending.add(path);
    renderOfflineButton(button);
    try {
      const result = await offlineRequest(deleting ? 'remove' : 'save', path);
      offlineRevision++;
      if (deleting) downloaded.delete(path);
      else downloaded.set(path, result.external || 0);
      if (deleting) announce(labels.offline_reading_remove);
      else announce(result.external ? labels.offline_reading_partial : labels.offline_reading_saved, path);
    } catch { announce(deleting ? labels.offline_reading_delete_error : labels.offline_reading_error); }
    finally {
      pending.delete(path);
      list.querySelectorAll<HTMLButtonElement>('.bookmark-download').forEach(renderOfflineButton);
    }
  }
  async function removeBookmark(path: string) {
    const normal = pathKey(path);
    if (pending.has(normal)) return false;
    if (offlineAvailable()) {
      let hasCopy = downloaded.has(normal);
      try {
        const result = await offlineRequest('list');
        // The article button works before the bookmarks dialog has populated its cache.
        hasCopy = !!result.copies?.some(copy => copy.path === normal);
        if (hasCopy) {
          await offlineRequest('remove', normal);
          downloaded.delete(normal);
        }
      } catch {
        // Do not orphan a known downloaded article if deletion itself failed.
        if (hasCopy) { announce(labels.offline_reading_delete_error); return false; }
      }
    }
    return change(path);
  }

  function read(): Bookmark[] {
    const items = JSON.parse(localStorage.getItem(key) || '[]');
    return items.filter((item: Bookmark) =>
      typeof item?.path === 'string' && item.path.startsWith('/') &&
      new URL(item.path, location.href).origin === location.origin &&
      typeof item.title === 'string' && typeof item.date === 'string');
  }

  function error() {
    const message = panel.dataset.error!;
    status.hidden = false;
    status.textContent = message;
    if (!panel.open) toast(message);
  }

  function change(path: string, add?: Bookmark) {
    try {
      const items = read().filter((entry) => entry.path !== path);
      if (add) items.unshift(add);
      localStorage.setItem(key, JSON.stringify(items));
      refresh();
      return true;
    } catch {
      error();
      return false;
    }
  }

  function refresh() {
    let items: Bookmark[];
    try {
      items = read();
    } catch {
      if (panel.open) {
        empty.hidden = true;
        error();
      }
      return;
    }
    status.hidden = true;
    count.textContent = String(items.length);
    if (toggle && current) {
      const saved = items.some((entry) => entry.path === current.path);
      toggle.setAttribute('aria-pressed', String(saved));
      toggle.querySelector('span')!.textContent = saved ? current.saved! : current.save!;
    }
    if (!panel.open) return;
    empty.hidden = items.length > 0;
    list.replaceChildren();
    items.forEach(({ path, title, date }, index) => {
      const row = document.createElement('li');
      const link = document.createElement('a');
      const time = document.createElement('time');
      const remove = document.createElement('button');
      link.href = path;
      link.textContent = title;
      time.textContent = date;
      link.append(time);
      remove.type = 'button';
      remove.textContent = panel.dataset.remove!;
      remove.setAttribute('aria-label', remove.textContent + ' · ' + title);
      remove.className = 'bookmark-remove';
      remove.onclick = async () => {
        if (!await removeBookmark(path)) return;
        const buttons = list.querySelectorAll<HTMLButtonElement>('.bookmark-remove');
        (buttons[index] || buttons[index - 1] || close).focus();
      };
      const actions = document.createElement('div');
      actions.className = 'bookmark-row-actions';
      const download = document.createElement('button');
      const state = document.createElement('span');
      state.className = 'bookmark-offline-state';
      download.type = 'button';
      download.className = 'bookmark-download';
      download.dataset.path = pathKey(path);
      download.dataset.title = title;
      download.onclick = () => void toggleOffline(download);
      actions.append(download, state);
      row.append(link, remove, actions);
      list.append(row);
      renderOfflineButton(download);
    });
    if (!hint) return;
    hint.hidden = !offlineLoaded || !available.size;
    void syncOffline();
  }

  if (toggle && current) {
    toggle.onclick = () => {
      const { path, title, date } = current as Bookmark;
      if (toggle.getAttribute('aria-pressed') === 'true') void removeBookmark(path);
      else change(path, { path, title, date });
    };
    toggle.parentElement!.hidden = false;
  }
  initTransfer(panel, client().root, refresh);
  opener.hidden = false;
  opener.onclick = () => {
    openDialog(panel);
    refresh();
  };
  close.onclick = () => closeDialog(panel);
  panel.addEventListener('click', (event) => {
    if (event.target === panel) closeDialog(panel);
  });
  panel.addEventListener('close', () => restoreDialogFocus(opener));
  window.addEventListener('pageshow', refresh);
  // Offline copies are shared across tabs without changing the bookmark storage key.
  const syncVisibleCopies = () => {
    if (panel.open && hint && !document.hidden) void syncOffline();
  };
  document.addEventListener('visibilitychange', syncVisibleCopies);
  window.addEventListener('online', syncVisibleCopies);
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (panel.open) refresh();
  });
  window.addEventListener('storage', (event) => {
    if (!event.key || event.key === key) refresh();
  });
  refresh();
}
