import { closeDialog, openDialog, restoreDialogFocus } from './dialogs';
import { focusDialogTarget } from './legacy-dialog';
import { client } from './helpers';

import { valid, type Position } from '../lib/reading-data';
type ReadingHistory = Record<string, Position>;

function position(prose: HTMLElement): Position {
  const rect = prose.getBoundingClientRect();
  const line = innerHeight * 0.32;
  const progress = (line - rect.top) / rect.height;
  const blocks = prose.children;
  let block = 0;
  let end = blocks.length;
  while (block + 1 < end) {
    const mid = (block + end) >> 1;
    if (blocks[mid].getBoundingClientRect().top <= line) block = mid;
    else end = mid;
  }
  const box = blocks[block]?.getBoundingClientRect();
  const fraction = box?.height ? (line - box.top) / box.height : 0;
  return { block, fraction: Math.max(0, Math.min(1, fraction)), progress };
}

function restore(prose: HTMLElement, saved: Position) {
  const block = prose.children[saved.block];
  const box = (block || prose).getBoundingClientRect();
  const offset = block ? saved.fraction : saved.progress;
  scrollBy(0, box.top + offset * box.height - innerHeight * 0.32);
}

const resumeHash = '#autuswing-resume';

export function initReaderSettings() {
  const prefix = 'autuswing:reader:' + client().root;
  const cards = document.querySelectorAll<HTMLAnchorElement>('.card-resume');
  if (cards.length) {
    const refresh = () => {
      let history: ReadingHistory = {};
      try {
        if (JSON.parse(localStorage.getItem(prefix + 'settings') || '{}')?.remember !== false)
          history = JSON.parse(localStorage.getItem(prefix + 'history') || '{}') || {};
      } catch {}
      cards.forEach((card) => {
        const saved = history[card.pathname];
        card.hidden = !valid(saved);
        if (!card.hidden) {
          card.hash = resumeHash;
          card.querySelector('span')!.textContent = Math.round(saved.progress * 100) + '%';
        }
      });
    };
    refresh();
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', refresh);
    window.addEventListener('autuswing:import', refresh);
  }
  const dialog = document.querySelector<HTMLDialogElement>('#reader-settings');
  const opener = document.querySelector<HTMLButtonElement>('.reader-open');
  const articleBody = document.querySelector<HTMLElement>('.article .prose');
  const prompt = document.querySelector<HTMLElement>('.reader-resume');
  if (!dialog || !opener || !articleBody || !prompt) return;
  const prose = articleBody;
  const resume = prompt;

  const path = location.pathname;
  const remember = dialog.querySelector('input')!;
  const focus = dialog.querySelector<HTMLButtonElement>('.reader-focus')!;
  const sample = dialog.querySelector<HTMLElement>('.reader-sample')!;
  const controls = [...dialog.querySelectorAll('select')];
  const unavailable = dialog.querySelector<HTMLElement>('[role=status]')!;

  function read<T extends object>(key: string): T {
    try {
      const value = JSON.parse(localStorage.getItem(prefix + key) || '{}');
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch {
      unavailable.hidden = false;
    }
    return {} as T;
  }
  function save(key: string, data: object) {
    try {
      localStorage.setItem(prefix + key, JSON.stringify(data));
    } catch {
      unavailable.hidden = false;
    }
  }
  function preview() {
    const style = getComputedStyle(prose);
    sample.style.fontSize = style.fontSize;
    sample.style.lineHeight = style.lineHeight;
  }
  function apply() {
    const [font, spacing, width] = controls.map((control) => Number(control.value));
    document.body.style.setProperty('--reading-width', width ? width + 'px' : '');
    prose.style.fontSize = font ? font + 'px' : '';
    prose.style.lineHeight = spacing ? String(spacing) : '';
    if (dialog?.open) preview();
    document.dispatchEvent(new Event('autuswing:layout-change'));
  }
  function preserve(update: () => void) {
    const current = position(prose);
    update();
    if (scrollY > 0 && current.progress > 0 && current.progress < 1) restore(prose, current);
  }
  function change() {
    preserve(apply);
    save('settings', {
      ...Object.fromEntries(controls.map((control) => [control.name, control.value])),
      remember: remember.checked,
    });
    if (!remember.checked) {
      resume.hidden = true;
      save('history', {});
    }
  }
  function setFocus(active: boolean) {
    preserve(() => document.body.classList.toggle('reader-focused', active));
    focus.textContent = (active ? focus.dataset.exit : focus.dataset.enter)!;
    document.dispatchEvent(new Event('autuswing:layout-change'));
  }

  const settings = read<Record<string, unknown>>('settings');
  for (const control of controls) {
    const value = settings[control.name];
    if ([...control.options].some((option) => option.value === value)) control.value = String(value);
  }
  remember.checked = settings.remember !== false;
  if (controls.some((control) => control.selectedIndex > 0)) apply();
  opener.onclick = () => {
    preview();
    openDialog(dialog);
  };
  dialog.querySelector('header button')!.addEventListener('click', () => closeDialog(dialog));
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeDialog(dialog);
  });
  dialog.addEventListener('close', () => restoreDialogFocus(opener));
  dialog.addEventListener('change', change);
  dialog.querySelector('.reader-reset')!.addEventListener('click', () => {
    controls.forEach((control) => (control.selectedIndex = 0));
    change();
  });
  focus.onclick = () => {
    closeDialog(dialog, true);
    setFocus(!document.body.classList.contains('reader-focused'));
  };
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.body.classList.contains('reader-focused') &&
        !event.defaultPrevented && !document.querySelector('dialog[open]')) setFocus(false);
  });

  let protecting = !!location.hash;
  let intentY: number | undefined;
  function protectPosition() {
    protecting = true;
    intentY = undefined;
  }
  function protectAnchor() {
    protectPosition();
    resume.hidden = true;
    if (!location.hash) {
      showResume();
      requestAnimationFrame(() => {
        if (location.hash || scrollY > 0 || !prose.contains(document.activeElement)) return;
        const heading = document.querySelector<HTMLElement>('.article-header h1');
        if (heading) {
          if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
          focusDialogTarget(heading);
        }
      });
    }
  }
  // Re-selecting a chapter can scroll without a hashchange. Listen before the
  // legacy contents dialog handles the click and scrolls the heading itself.
  document.addEventListener('click', (event) => {
    if (!location.hash || event.defaultPrevented || event.button || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
    if (link && link.hash === location.hash) protectAnchor();
  }, true);
  window.addEventListener('popstate', protectPosition);
  window.addEventListener('hashchange', protectAnchor);
  document.addEventListener('autuswing:search-target', protectAnchor);
  function readingIntent() {
    if (protecting && intentY === undefined && !document.querySelector('dialog[open]'))
      intentY = scrollY;
  }
  window.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && Math.abs(event.deltaY) > Math.abs(event.deltaX)) readingIntent();
  }, { passive: true });
  let start: Touch | undefined;
  window.addEventListener('touchstart', (event) => {
    start = event.touches.length === 1 ? event.touches[0] : undefined;
  }, { passive: true });
  window.addEventListener('touchmove', (event) => {
    if (!start || event.touches.length !== 1) return;
    const point = event.touches[0];
    if (Math.abs(point.clientY - start.clientY) > Math.abs(point.clientX - start.clientX))
      readingIntent();
  }, { passive: true });
  window.addEventListener('keydown', (event) => {
    if (!event.defaultPrevented && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key))
      readingIntent();
  });
  window.addEventListener('mousedown', (event) => {
    if (event.clientX >= document.documentElement.clientWidth) readingIntent();
  });

  function movedAfterIntent() {
    return intentY !== undefined && Math.abs(scrollY - intentY) > 4;
  }

  function showResume() {
    const saved = read<ReadingHistory>('history')[path];
    if (!remember.checked || !valid(saved)) return;
    const continueReading = () => {
      resume.hidden = true;
      protecting = false;
      restore(prose, saved);
      const target = prose.children[saved.block] as HTMLElement | undefined;
      if (target && !target.hasAttribute('tabindex') && target.tabIndex < 0) target.tabIndex = -1;
      if (target) focusDialogTarget(target);
    };
    if (location.hash === resumeHash && !document.getElementById(resumeHash.slice(1))) {
      window.addEventListener('pageshow', () => {
        if (location.hash !== resumeHash) return;
        history.replaceState(history.state, '', location.pathname + location.search);
        // A slow load can finish before the debounced scroll recorder runs.
        if (protecting && !movedAfterIntent()) continueReading();
      }, { once: true });
    } else if (!location.hash) {
      resume.querySelector('span')!.textContent = Math.round(saved.progress * 100) + '%';
      resume.hidden = false;
    }
    resume.querySelector('button')!.onclick = continueReading;
    resume.querySelectorAll('button')[1].onclick = () => {
      resume.hidden = true;
      // A pending scroll timer or pagehide must not recreate the cleared position.
      protecting = true;
      intentY = undefined;
      updateHistory();
    };
  }

  showResume();
  function syncReaderSettings() {
    protecting = true;
    intentY = undefined;
    resume.hidden = true;
    const next = read<Record<string, unknown>>('settings');
    remember.checked = next.remember !== false;
    preserve(() => {
      for (const control of controls) control.value = String(next[control.name] ?? '0');
      apply();
    });
    if (!location.hash) showResume();
  }
  window.addEventListener('autuswing:import', syncReaderSettings);
  window.addEventListener('storage', (event) => {
    if (event.key === prefix + 'history') {
      // Refresh the visible prompt and its click target without reopening a dismissed prompt.
      if (event.storageArea === localStorage && !resume.hidden && !location.hash) {
        resume.hidden = true;
        showResume();
      }
      return;
    }
    // A stale unchecked remember box would clear imported history on the next font change.
    if (event.key !== null && event.key !== prefix + 'settings') return;
    if (event.storageArea === localStorage) syncReaderSettings();
  });

  function updateHistory(current?: Position) {
    const history = read<ReadingHistory>('history');
    delete history[path];
    if (current) history[path] = current;
    save('history', Object.fromEntries(Object.entries(history).slice(-40)));
  }
  let timer: number | undefined;
  function record() {
    clearTimeout(timer);
    // A gesture inside a wide code block or table may never scroll the article.
    if (protecting && movedAfterIntent()) protecting = false;
    if (protecting || !remember.checked || scrollY < 100 || read<Record<string, unknown>>('settings').remember === false) return;
    const rect = prose.getBoundingClientRect();
    if (rect.bottom <= innerHeight + 12) {
      if (read<ReadingHistory>('history')[path]) updateHistory();
    } else if (rect.height > innerHeight && rect.top < 0) {
      updateHistory(position(prose));
    }
  }
  window.addEventListener('scroll', () => {
    clearTimeout(timer);
    timer = window.setTimeout(record, 500);
  }, { passive: true });
  window.addEventListener('pagehide', record);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) record();
  });
}
