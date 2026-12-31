import { searchMatches, matchPreview, normalize, type SearchItem } from '../lib/search';
import { client } from './helpers';
import { focusDialogTarget, isLegacyDialog } from './legacy-dialog';
import { openDialog, closeDialog, restoreDialogFocus } from './dialogs';

let disposeSearch: (() => void) | undefined;

export function initSearch() {
  disposeSearch?.();
  const dialog = document.querySelector<HTMLDialogElement>('.search-dialog');
  if (!dialog) return;
  const subscriptions: (() => void)[] = [];
  const listen = (
    target: EventTarget,
    name: string,
    handler: EventListener,
    options?: AddEventListenerOptions | boolean,
  ) => {
    target.addEventListener(name, handler, options);
    subscriptions.push(() => target.removeEventListener(name, handler, options));
  };
  const input = dialog.querySelector<HTMLInputElement>('input')!,
    list = dialog.querySelector<HTMLUListElement>('.search-results')!,
    status = dialog.querySelector<HTMLElement>('.search-status')!,
    config = client();
  let data: SearchItem[] | undefined,
    pending: Promise<SearchItem[]> | undefined,
    selected = -1,
    timer: ReturnType<typeof setTimeout> | undefined,
    generation = 0,
    trigger: HTMLElement | null = null;
  // Search is an overlay, so its query is not encoded in the page URL. Keep
  // only this small UI snapshot on the source history entry, for a cold back
  // navigation where the browser cannot restore the document from BFCache.
  // Older Safari has no Navigation API. Keep the same per-entry lifetime
  // with History state, including when the document must be loaded again.
  const navigation = window.navigation?.activation ? window.navigation : undefined;
  function entryState() {
    return navigation ? navigation.currentEntry?.getState() : history.state;
  }
  type SearchSnapshot = { query: string; scrollTop: number; selected: number };
  function snapshot(): SearchSnapshot | undefined {
    try {
      const value = entryState()?.autuswingSearch;
      if (
        typeof value?.query === 'string' &&
        Number.isFinite(value.scrollTop) &&
        Number.isInteger(value.selected)
      )
        return value;
    } catch {}
  }
  function remember(value?: SearchSnapshot) {
    try {
      const previous = entryState();
      if (previous != null && Object.getPrototypeOf(previous) !== Object.prototype) return;
      if (!value && !previous?.autuswingSearch) return;
      const state = { ...previous };
      if (value) state.autuswingSearch = value;
      else delete state.autuswingSearch;
      if (navigation) navigation.updateCurrentEntry({ state });
      else history.replaceState(state, '');
    } catch {} // A restricted history API must not prevent normal navigation.
  }
  function load() {
    return data
      ? Promise.resolve(data)
      : (pending ??= fetch(config.search)
          .then((res) => {
            if (!res.ok) throw new Error(String(res.status));
            return res.json();
          })
          .then((items) => (data = items))
          .catch((error) => {
            pending = undefined;
            throw error;
          }));
  }
  function highlight(node: HTMLElement, value: string, terms: string[]) {
    // Map normalized code points back to original character spans (NFKC can
    // expand a single glyph). Never interpret search content as HTML.
    let normal = '',
      offset = 0;
    const spans: { start: number; end: number }[] = [];
    for (const character of value) {
      const normalized = normalize(character);
      for (let i = 0; i < normalized.length; i++)
        spans.push({ start: offset, end: offset + character.length });
      normal += normalized;
      offset += character.length;
    }
    const ranges: { start: number; end: number }[] = [];
    for (const term of terms) {
      let i = normal.indexOf(term);
      while (i >= 0) {
        ranges.push({
          start: spans[i]?.start ?? 0,
          end: spans[i + term.length - 1]?.end ?? value.length,
        });
        i = normal.indexOf(term, i + Math.max(1, term.length));
      }
    }
    ranges.sort((a, b) => a.start - b.start);
    let cursor = 0;
    for (const r of ranges) {
      if (r.start < cursor) continue;
      node.append(document.createTextNode(value.slice(cursor, r.start)));
      const mark = document.createElement('mark');
      mark.textContent = value.slice(r.start, r.end);
      node.append(mark);
      cursor = r.end;
    }
    node.append(document.createTextNode(value.slice(cursor)));
  }
  async function run(openFirst = false) {
    const current = ++generation,
      query = input.value.trim(),
      terms = normalize(query).split(/\s+/).filter(Boolean);
    selected = -1;
    list.replaceChildren();
    if (!terms.length) {
      status.textContent = config.labels.search_hint;
      return;
    }
    status.textContent = config.labels.loading;
    try {
      const items = await load();
      if (current !== generation) return;
      const results = searchMatches(items, query, config.searchLimit);
      status.textContent = results.length
        ? config.labels.search_results.replace('{n}', String(results.length))
        : config.labels.empty;
      for (const result of results) {
        const { item, terms, passage } = result;
        const li = document.createElement('li'),
          a = document.createElement('a'),
          h = document.createElement('h3'),
          p = document.createElement('p');
        a.href = passage ? item.url + '#' + encodeURIComponent(passage.id) : item.url;
        highlight(h, item.title, terms);
        highlight(p, matchPreview(result, config.searchOptions.excerpt_length), terms);
        a.append(h, p);
        li.append(a);
        list.append(li);
      }
      if (openFirst && dialog?.open && !dialog.dataset.closing && document.activeElement === input)
        list.querySelector('a')?.click();
    } catch {
      if (current === generation) status.textContent = config.labels.error;
    }
  }
  const open = (el: HTMLElement | null, restoring = false) => {
    trigger = el?.closest('dialog')
      ? [...document.querySelectorAll<HTMLElement>('.search-open')].find(
          (node) => node.getClientRects().length,
        ) || null
      : el;
    openDialog(dialog);
    input.focus();
    if (!restoring && input.value.trim() && !list.childElementCount) {
      clearTimeout(timer);
      void run();
    }
    if (config.searchOptions.preload) load().catch(() => {});
  };
  document
    .querySelectorAll<HTMLElement>('.search-open')
    .forEach((button) => listen(button, 'click', () => open(button)));
  // The mobile layout scrolls the list independently. Wider layouts scroll the dialog.
  const resultsScroller = () => (list.scrollHeight > list.clientHeight ? list : dialog);
  const selectResult = (links: HTMLAnchorElement[], index: number) => {
    selected = index;
    links.forEach((link, i) => link.classList.toggle('selected', i === selected));
  };
  listen(list, 'focusin', (event) => {
    const links = [...list.querySelectorAll<HTMLAnchorElement>('a')];
    const index = links.indexOf(event.target as HTMLAnchorElement);
    if (index >= 0 && index !== selected) selectResult(links, index);
  });
  const closeButton = dialog.querySelector('.search-close');
  if (closeButton) listen(closeButton, 'click', () => closeDialog(dialog));
  listen(dialog, 'click', (e) => {
    if (e.target === dialog) closeDialog(dialog);
  });
  // Legacy dialogs close synchronously on pagehide to unlock the body.
  // Capture before that cleanup so it cannot discard a result's return state.
  let leavingWithSearch = false;
  listen(window, 'pagehide', () => {
    leavingWithSearch = dialog.open && isLegacyDialog(dialog) && !dialog.dataset.closing;
  }, true);
  listen(dialog, 'close', () => {
    generation++;
    const replaced = dialog.dataset.replaced === 'true';
    if (replaced) delete dialog.dataset.replaced;
    if (!leavingWithSearch) remember();
    if (!replaced) restoreDialogFocus(trigger);
  });
  listen(list, 'click', (event) => {
    const e = event as MouseEvent;
    const link =
      e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (
      e.defaultPrevented ||
      e.button ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      !link ||
      link.origin !== location.origin
    )
      return;
    if (link.pathname === location.pathname && link.search === location.search) {
      const id = decodeURIComponent(link.hash.slice(1));
      const target = id && document.getElementById(id);
      if (target && target.closest('.prose')) {
        e.preventDefault();
        if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
        trigger = target;
        closeDialog(dialog, true);
        if (location.hash !== link.hash) location.hash = link.hash;
        else target.scrollIntoView({ block: 'start' });
        document.dispatchEvent(new Event('autuswing:search-target'));
        return;
      }
      closeDialog(dialog, true);
      return;
    }
    const links = [...list.querySelectorAll<HTMLAnchorElement>('a')];
    selectResult(links, links.indexOf(link));
    remember({ query: input.value, scrollTop: resultsScroller().scrollTop, selected });
  });
  listen(input, 'input', () => {
    clearTimeout(timer);
    generation++;
    selected = -1;
    list.replaceChildren();
    status.textContent = input.value.trim() ? config.labels.loading : config.labels.search_hint;
    timer = setTimeout(run, 120);
  });
  listen(dialog, 'keydown', (event) => {
    const e = event as KeyboardEvent;
    if (e.isComposing || e.key === 'Process') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDialog(dialog);
      return;
    }
    const links = [...list.querySelectorAll<HTMLAnchorElement>('a')];
    if (['ArrowDown', 'ArrowUp'].includes(e.key) && links.length) {
      const focused = links.indexOf(e.target as HTMLAnchorElement);
      if (focused < 0 && e.target !== input) return;
      e.preventDefault();
      if (focused >= 0) selected = focused;
      if (selected === -1 && e.key === 'ArrowUp') selected = 0;
      selectResult(
        links,
        (selected + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length,
      );
      if (focused >= 0) focusDialogTarget(links[selected]);
      links[selected].scrollIntoView({ block: 'nearest' });
    }
    if (e.key === 'Enter' && e.target === input && input.value.trim()) {
      e.preventDefault();
      if (links.length) links[Math.max(0, selected)].click();
      else {
        clearTimeout(timer);
        void run(true);
      }
    }
  });
  listen(document, 'keydown', (event) => {
    const e = event as KeyboardEvent;
    if (
      !config.searchOptions.shortcut ||
      e.altKey ||
      (e.target instanceof HTMLElement &&
        (e.target.matches('input,textarea,select') || e.target.isContentEditable))
    )
      return;
    if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) || e.key === '/') {
      e.preventDefault();
      open(document.activeElement as HTMLElement);
    }
  });
  listen(window, 'pageshow', (e) => {
    const event = e as PageTransitionEvent;
    const reopen = leavingWithSearch;
    leavingWithSearch = false;
    if (event.persisted && !reopen) return;
    const traversal = navigation
      ? navigation.activation?.navigationType === 'traverse'
      : (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)
          ?.type === 'back_forward' || performance.navigation?.type === 2;
    if (!event.persisted && !traversal) return;
    const saved = snapshot();
    if (!saved?.query.trim() || dialog.open) return;
    const reuse = event.persisted && input.value === saved.query && list.childElementCount > 0;
    input.value = saved.query;
    open(document.querySelector<HTMLElement>('.search-open:not([hidden])'), true);
    const ready = reuse ? Promise.resolve() : run();
    void ready.then(() => {
      if (!dialog.open || input.value !== saved.query) return;
      resultsScroller().scrollTop = saved.scrollTop;
      const links = [...list.querySelectorAll<HTMLAnchorElement>('a')];
      selectResult(links, Math.min(links.length - 1, Math.max(-1, saved.selected)));
    });
  });
  const cleanup = () => {
    clearTimeout(timer);
    timer = undefined;
    generation++;
    subscriptions.splice(0).forEach((remove) => remove());
    if (disposeSearch === cleanup) disposeSearch = undefined;
  };
  listen(window, 'pagehide', (event) => {
    clearTimeout(timer);
    timer = undefined;
    if (!(event as PageTransitionEvent).persisted) cleanup();
  });
  disposeSearch = cleanup;
  return cleanup;
}
