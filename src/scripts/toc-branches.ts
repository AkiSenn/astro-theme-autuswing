type Row = {
  item: HTMLElement;
  link: HTMLAnchorElement;
  parent?: Row;
  toggle?: HTMLButtonElement;
};

export function chapterParents(depths: number[]) {
  const stack: number[] = [];
  return depths.map((depth, index) => {
    while (stack.length && depths[stack[stack.length - 1]] >= depth) stack.pop();
    const parent = stack[stack.length - 1];
    stack.push(index);
    return parent ?? -1;
  });
}

export function tocBranches(links: HTMLAnchorElement[]) {
  const lists = new Set(links.map((link) => link.parentElement?.parentElement));
  const rows: Row[] = [];
  const byLink = new Map<HTMLAnchorElement, Row>();
  const folded = new Set<string>();

  function render() {
    for (const { item, parent, toggle, link } of rows) {
      item.hidden = !!parent && (parent.item.hidden || folded.has(parent.link.hash));
      if (toggle) toggle.setAttribute('aria-expanded', String(!folded.has(link.hash)));
    }
  }

  for (const list of lists) {
    if (!list?.classList.contains('toc')) continue;
    const items = [...list.querySelectorAll<HTMLElement>('.toc-item')];
    const parents = chapterParents(items.map((item) => Number(item.style.getPropertyValue('--depth'))));
    const local: Row[] = [];
    items.forEach((item, index) => {
      const link = item.querySelector<HTMLAnchorElement>('.toc-link')!;
      const parent = local[parents[index]];
      const row = { item, link, parent };
      local.push(row);
      rows.push(row);
      byLink.set(link, row);
      if (!parent || parent.toggle) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'toc-toggle';
      button.setAttribute('aria-expanded', 'true');
      button.setAttribute('aria-label', list.dataset.branchLabel + ' · ' + parent.link.textContent?.trim());
      button.onclick = () => {
        const hash = parent.link.hash;
        if (folded.has(hash)) folded.delete(hash);
        else {
          button.focus({ preventScroll: true });
          folded.add(hash);
        }
        render();
      };
      parent.toggle = button;
      parent.item.classList.add('toc-branch');
      parent.item.append(button);
    });
  }

  return {
    reveal(link: HTMLAnchorElement) {
      let parent = byLink.get(link)?.parent;
      let changed = false;
      while (parent) {
        if (folded.delete(parent.link.hash)) changed = true;
        parent = parent.parent;
      }
      if (changed) render();
    },
    dispose() {
      for (const { item, toggle } of rows) {
        item.hidden = false;
        item.classList.remove('toc-branch');
        toggle?.remove();
      }
    },
  };
}
