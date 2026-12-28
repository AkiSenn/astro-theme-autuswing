import { openDialog, closeDialog } from './dialogs';
import { client } from './helpers';

type Reference = { href: string; path: string; title: string; excerpt: string };

export function initArticleReferences() {
  const data = document.querySelector('#article-reference-data');
  const dialog = document.querySelector<HTMLDialogElement>('#article-reference-dialog');
  if (!data || !dialog) return;
  const references: Reference[] = JSON.parse(data.textContent || '[]');
  const lookup = new Map(references.map(ref => [ref.href, ref]));
  const popup = document.createElement('div');
  popup.className = 'reference-hover';
  popup.hidden = true;
  popup.setAttribute('role', 'tooltip');
  popup.id = 'article-reference-tooltip';
  document.body.append(popup);
  const heading = dialog.querySelector<HTMLElement>('h2')!;
  const excerpt = dialog.querySelector<HTMLElement>('.reference-excerpt')!;
  const open = dialog.querySelector<HTMLAnchorElement>('.reference-open')!;
  const close = dialog.querySelector<HTMLButtonElement>('button')!;
  const labels = client().labels;
  let active: HTMLAnchorElement | undefined;
  let opener: HTMLButtonElement | undefined;
  function hide() {
    active?.removeAttribute('aria-describedby');
    active = undefined;
    popup.hidden = true;
  }
  function show(link: HTMLAnchorElement, ref: Reference) {
    if (dialog?.open) return;
    hide();
    active = link;
    const title = document.createElement('strong');
    const detail = document.createElement('span');
    title.textContent = ref.title;
    detail.textContent = ref.excerpt;
    popup.replaceChildren(title, detail);
    link.setAttribute('aria-describedby', popup.id);
    popup.hidden = false;
    const rect = link.getBoundingClientRect(), gap = 10;
    const box = popup.getBoundingClientRect();
    popup.style.left = Math.max(gap, Math.min(rect.left, innerWidth - box.width - gap)) + 'px';
    popup.style.top = (rect.bottom + gap + box.height < innerHeight
      ? rect.bottom + gap : Math.max(gap, rect.top - box.height - gap)) + 'px';
  }
  close.onclick = () => closeDialog(dialog);
  dialog.addEventListener('close', () => { opener?.focus(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) closeDialog(dialog); });
  const hover = matchMedia('(hover: hover)').matches;
  document.querySelectorAll<HTMLAnchorElement>('.prose a[href]').forEach(link => {
    const ref = lookup.get(link.getAttribute('href') || '');
    if (!ref) return;
    if (hover) {
      link.addEventListener('mouseenter', () => show(link, ref));
      link.addEventListener('mouseleave', hide);
    }
    link.addEventListener('focus', () => show(link, ref));
    link.addEventListener('blur', hide);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reference-preview-button';
    button.textContent = 'ⓘ';
    button.setAttribute('aria-label', labels.reference_preview + ' · ' + ref.title);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.id);
    button.onclick = () => {
      hide();
      opener = button;
      heading.textContent = ref.title;
      excerpt.textContent = ref.excerpt;
      open.href = ref.path;
      openDialog(dialog);
      close.focus();
    };
    link.insertAdjacentElement('afterend', button);
  });
  window.addEventListener('scroll', hide, { passive: true });
  window.addEventListener('resize', hide);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
}
