import { client, toast } from './helpers';
import { openDialog, closeDialog, restoreDialogFocus } from './dialogs';

type Bookmark = { path: string; title: string; date: string };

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
      remove.onclick = () => {
        if (!change(path)) return;
        const buttons = list.querySelectorAll('button');
        (buttons[index] || buttons[index - 1] || close).focus();
      };
      row.append(link, remove);
      list.append(row);
    });
  }

  if (toggle && current) {
    toggle.onclick = () => {
      const { path, title, date } = current as Bookmark;
      change(path, toggle.getAttribute('aria-pressed') === 'true' ? undefined : { path, title, date });
    };
    toggle.parentElement!.hidden = false;
  }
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
  window.addEventListener('storage', (event) => {
    if (!event.key || event.key === key) refresh();
  });
  refresh();
}
