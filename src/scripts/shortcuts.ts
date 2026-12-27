import { client } from './helpers';
import { openDialog, closeDialog, restoreDialogFocus } from './dialogs';
import { isEditableTarget, resolveChordTarget } from '../lib/shortcuts-logic';

let disposeShortcuts: (() => void) | undefined;

export function initShortcuts() {
  disposeShortcuts?.();
  const dialog = document.querySelector<HTMLDialogElement>('.shortcuts-dialog');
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

  let trigger: HTMLElement | null = null;
  let chordArmed = false;
  let chordTimer: ReturnType<typeof setTimeout> | undefined;

  const clearChord = () => {
    chordArmed = false;
    if (chordTimer) {
      clearTimeout(chordTimer);
      chordTimer = undefined;
    }
  };

  const navMap = new Map<string, HTMLAnchorElement>();
  const pathMap = new Map<string, string>();
  document.querySelectorAll<HTMLAnchorElement>('nav a[href]').forEach((anchor) => {
    try {
      const url = new URL(anchor.href, location.href);
      if (url.origin !== location.origin) return;
      const pathname = url.pathname.endsWith('/') ? url.pathname : url.pathname + '/';
      if (!navMap.has(pathname)) {
        navMap.set(pathname, anchor);
        pathMap.set(pathname, url.pathname);
      }
    } catch {}
  });

  if (dialog) {
    const closeBtn = dialog.querySelector('.shortcuts-close');
    if (closeBtn) listen(closeBtn, 'click', () => closeDialog(dialog));
    listen(dialog, 'click', (event) => {
      if (event.target === dialog) closeDialog(dialog);
    });
    listen(dialog, 'close', () => {
      const replaced = dialog.dataset.replaced === 'true';
      if (replaced) delete dialog.dataset.replaced;
      else restoreDialogFocus(trigger);
    });
  }

  listen(document, 'keydown', (event) => {
    const e = event as KeyboardEvent;
    if (e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;

    if (e.key === '?') {
      if (!dialog) return;
      const otherOpen = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].some(
        (node) => node !== dialog,
      );
      if (otherOpen) return;
      e.preventDefault();
      clearChord();
      if (dialog.open) closeDialog(dialog);
      else {
        trigger = document.activeElement as HTMLElement | null;
        openDialog(dialog);
      }
      return;
    }

    const activeDialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (activeDialog) {
      if (e.key === '[' && activeDialog.matches('.contents-dialog')) {
        e.preventDefault();
        closeDialog(activeDialog);
      }
      clearChord();
      return;
    }

    if (chordArmed) {
      const destination = resolveChordTarget(e.key, pathMap, client().root);
      clearChord();
      if (destination) {
        e.preventDefault();
        const anchor = navMap.get(destination);
        if (anchor) anchor.click();
        else location.assign(destination);
      }
      return;
    }

    if (e.key === 'g' && !e.shiftKey) {
      chordArmed = true;
      chordTimer = setTimeout(clearChord, 900);
      return;
    }

    if (e.key === 't' && !e.shiftKey) {
      const toggle = document.querySelector<HTMLButtonElement>('.mode-toggle');
      if (toggle) {
        e.preventDefault();
        toggle.click();
      }
      return;
    }

    if (e.key === '[') {
      const closeToc = document.querySelector<HTMLButtonElement>('.reading-contents-close');
      if (closeToc && !closeToc.hidden && closeToc.getClientRects().length) {
        e.preventDefault();
        closeToc.click();
        return;
      }
      const openToc = [...document.querySelectorAll<HTMLButtonElement>('.contents-open,.goto-toc')].find(
        (btn) => !btn.hidden && btn.getClientRects().length,
      );
      if (openToc) {
        e.preventDefault();
        openToc.click();
      }
    }
  });

  const cleanup = () => {
    clearChord();
    subscriptions.splice(0).forEach((remove) => remove());
    if (disposeShortcuts === cleanup) disposeShortcuts = undefined;
  };
  listen(window, 'pagehide', (event) => {
    clearChord();
    if (dialog?.open) closeDialog(dialog, true);
    if (!(event as PageTransitionEvent).persisted) cleanup();
  });
  disposeShortcuts = cleanup;
  return cleanup;
}
