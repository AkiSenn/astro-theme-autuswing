import { imageGestures } from './image-gestures';
import { client, copy, toast } from './helpers';
import { openDialog, closeDialog, restoreDialogFocus } from './dialogs';

let disposeMedia: (() => void) | undefined;

export function initMedia() {
  disposeMedia?.();
  const config = client();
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
  const feed = document.querySelector<HTMLDialogElement>('.feed-dialog');
  if (feed && typeof window.XSLTProcessor !== 'function') {
    let opener: HTMLElement | null = null;
    const status = feed.querySelector<HTMLElement>('[role=status]')!;
    document.querySelectorAll<HTMLAnchorElement>('[data-feed-link]').forEach((link) => {
      link.setAttribute('aria-haspopup', 'dialog');
      listen(link, 'click', (event) => {
        const e = event as MouseEvent;
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button !== 0) return;
        event.preventDefault();
        opener = link;
        status.textContent = '';
        openDialog(feed);
      });
    });
    listen(feed.querySelector('header button')!, 'click', () => closeDialog(feed));
    listen(feed, 'close', () => restoreDialogFocus(opener));
    listen(feed, 'click', (event) => {
      if (event.target === feed) closeDialog(feed);
    });
    feed.querySelectorAll('a').forEach((link) => {
      const label = link.textContent;
      link.textContent = label + ' · ' + link.href;
      const button = link.nextElementSibling!;
      button.setAttribute('aria-label', button.textContent + ' ' + label);
      listen(button, 'click', async () => {
        try {
          await copy(link.href);
          status.textContent = label + ' · ' + config.labels.copied;
        } catch {
          status.textContent = config.labels.feed_copy_error;
        }
      });
    });
  }
  document.querySelectorAll<HTMLElement>('.prose pre').forEach((block) => {
    if (block.closest('.code-block')) return;
    const code = block.querySelector('code');
    if (!code) return;
    const language =
      block.dataset.language ||
      [...code.classList].find((c) => c.startsWith('language-'))?.slice(9) ||
      'code';
    const badge = document.createElement('span');
    badge.className = 'code-language';
    badge.textContent = language;
    const wrapper = document.createElement('div');
    wrapper.className = 'code-block';
    const toolbar = document.createElement('div');
    toolbar.className = 'code-toolbar';
    block.before(wrapper);
    toolbar.append(badge);
    if (block.dataset.filename) {
      const filename = document.createElement('span');
      filename.className = 'code-filename';
      filename.textContent = block.dataset.filename;
      filename.title = block.dataset.filename;
      toolbar.append(filename);
    }
    wrapper.append(toolbar, block);
    const actions = document.createElement('div');
    actions.className = 'code-actions';
    const wrapButton = document.createElement('button');
    wrapButton.type = 'button';
    wrapButton.className = 'wrap-code';
    wrapButton.textContent = config.labels.wrap_code || '换行';
    wrapButton.setAttribute('aria-pressed', 'false');
    wrapButton.setAttribute('aria-label', `${config.labels.wrap_code || '换行'} (${language})`);
    listen(wrapButton, 'click', () => {
      const wrapped = wrapper.classList.toggle('is-wrapped');
      wrapButton.setAttribute('aria-pressed', String(wrapped));
    });
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy-code';
    button.textContent = config.labels.copy;
    button.setAttribute('aria-label', `${config.labels.copy} (${language})`);
    listen(button, 'click', async () => {
      try {
        await copy(code.textContent || '');
        toast(config.labels.copied);
      } catch {
        toast(
          document.documentElement.lang.toLowerCase().startsWith('en')
            ? 'Copy failed. Select the code and copy it manually.'
            : '复制失败，请选中代码后手动复制。',
        );
      }
    });
    actions.append(wrapButton, button);
    toolbar.append(actions);
  });
  document.querySelectorAll<HTMLElement>('.prose :is(h2,h3,h4,h5,h6)[id]').forEach((heading) => {
    if (heading.querySelector(':scope > .heading-link-slot')) return;
    const title = heading.textContent || '';
    heading.setAttribute('aria-label', title);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'heading-link';
    button.title = `${config.labels.copy_heading_link || '复制章节链接'}：${title}`;
    button.setAttribute('aria-label', button.title);
    // The visible hash is CSS generated, so TOC text and copied content stay clean.
    listen(button, 'click', async () => {
      try {
        const url = new URL(document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href);
        url.hash = heading.id;
        await copy(url.href);
        toast(config.labels.copied);
      } catch {
        toast(config.labels.shareError);
      }
    });
    const slot = document.createElement('span');
    slot.className = 'heading-link-slot';
    slot.append(button);
    heading.append(slot);
  });
  const canonical = () => document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href;
  document.querySelectorAll('.copy-link,.share-copy').forEach((button) =>
    listen(button, 'click', async () => {
      try {
        await copy(canonical());
        toast(config.labels.copied);
      } catch {
        toast(config.labels.shareError);
      }
    }),
  );
  document.querySelectorAll<HTMLElement>('.share-native').forEach((button) => {
    if (!navigator.share) {
      button.hidden = true;
      return;
    }
    listen(button, 'click', async () => {
      try {
        await navigator.share({
          title: document.querySelector('h1')?.textContent || document.title,
          url: canonical(),
        });
      } catch (error) {
        if ((error as Error).name !== 'AbortError') toast(config.labels.shareError);
      }
    });
  });
  const dialog = document.querySelector<HTMLDialogElement>('.image-dialog');
  const cleanup = () => {
    subscriptions.splice(0).forEach((remove) => remove());
    if (disposeMedia === cleanup) disposeMedia = undefined;
  };
  listen(window, 'pagehide', (event) => {
    if (dialog?.open) closeDialog(dialog, true);
    if (!(event as PageTransitionEvent).persisted) cleanup();
  });
  if (!config.article.lightbox || !dialog) {
    disposeMedia = cleanup;
    return cleanup;
  }
  let trigger: HTMLElement | null = null;
  let currentIndex = -1;
  let zoomed = false;
  const preview = dialog.querySelector<HTMLImageElement>('.image-stage > img, img')!;
  const prevBtn = dialog.querySelector<HTMLButtonElement>('.image-prev');
  const nextBtn = dialog.querySelector<HTMLButtonElement>('.image-next');
  const zoomBtn = dialog.querySelector<HTMLButtonElement>('.image-zoom');
  const captionEl = dialog.querySelector<HTMLElement>('.image-caption');
  const counterEl = dialog.querySelector<HTMLElement>('.image-counter');
  const gallery = [...document.querySelectorAll<HTMLImageElement>('.prose img')].filter(
    (img) => !img.closest('a'),
  );

  const imageCaption = (img: HTMLImageElement) =>
    img.closest('figure')?.querySelector('figcaption')?.textContent?.trim() || img.alt?.trim() || '';

  const stage = dialog.querySelector<HTMLElement>('.image-stage')!;
  const setZoom = (next: boolean, width?: number) => {
    zoomed = next;
    preview.style.width = next && width ? width + 'px' : '';
    if (!next) stage.scrollLeft = stage.scrollTop = 0;
    dialog.classList.toggle('is-zoomed', zoomed);
    if (zoomBtn) zoomBtn.setAttribute('aria-pressed', String(zoomed));
  };

  const showAt = (index: number) => {
    if (!gallery.length) return;
    gestures.reset();
    currentIndex = (index + gallery.length) % gallery.length;
    const img = gallery[currentIndex];
    setZoom(false);
    preview.src = img.dataset.fullsize || (img.srcset ? img.src : img.currentSrc || img.src);
    preview.alt = img.alt;
    const caption = imageCaption(img);
    if (captionEl) {
      captionEl.textContent = caption;
      captionEl.hidden = !caption;
    }
    const multi = gallery.length > 1;
    if (prevBtn) prevBtn.hidden = !multi;
    if (nextBtn) nextBtn.hidden = !multi;
    if (counterEl) {
      counterEl.textContent = `${currentIndex + 1} / ${gallery.length}`;
      counterEl.hidden = !multi;
    }
  };

  const gestures = imageGestures(stage, preview, () => zoomed, setZoom, (step) => {
    if (gallery.length > 1) showAt(currentIndex + step);
  });
  subscriptions.push(gestures.dispose);

  gallery.forEach((img, index) => {
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.setAttribute(
      'aria-label',
      `${config.labels.preview_image || '预览图片'}：${img.alt || config.labels.article_image || '文章配图'}`,
    );
    const open = () => {
      trigger = img;
      showAt(index);
      openDialog(dialog);
    };
    listen(img, 'click', open);
    listen(img, 'keydown', (event) => {
      const e = event as KeyboardEvent;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });

  if (prevBtn) listen(prevBtn, 'click', () => showAt(currentIndex - 1));
  if (nextBtn) listen(nextBtn, 'click', () => showAt(currentIndex + 1));
  if (zoomBtn) listen(zoomBtn, 'click', () => setZoom(!zoomed));
  listen(preview, 'click', () => setZoom(!zoomed));
  listen(dialog, 'keydown', (event) => {
    const e = event as KeyboardEvent;
    if (e.key === 'ArrowLeft' && gallery.length > 1) {
      e.preventDefault();
      showAt(currentIndex - 1);
    } else if (e.key === 'ArrowRight' && gallery.length > 1) {
      e.preventDefault();
      showAt(currentIndex + 1);
    } else if (e.key.toLowerCase() === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      setZoom(!zoomed);
    }
  });
  const closeButton = dialog.querySelector('.image-close');
  if (closeButton) listen(closeButton, 'click', () => closeDialog(dialog));
  listen(dialog, 'click', (e) => {
    if (e.target === dialog || (e.target as Element)?.classList?.contains('image-stage'))
      closeDialog(dialog);
  });
  listen(dialog, 'close', () => {
    gestures.reset();
    setZoom(false);
    const replaced = dialog.dataset.replaced === 'true';
    if (replaced) {
      delete dialog.dataset.replaced;
      return;
    }
    restoreDialogFocus(trigger);
  });
  disposeMedia = cleanup;
  return cleanup;
}
