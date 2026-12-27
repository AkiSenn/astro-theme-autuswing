export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    matches?: (selector: string) => boolean;
  };
  if (el.isContentEditable) return true;
  if (typeof el.matches === 'function') return el.matches('input,textarea,select,[contenteditable]');
  const tag = (el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function resolveChordTarget(
  key: string,
  available: ReadonlyMap<string, string>,
  root = '/',
): string | undefined {
  const routes: Record<string, string> = {
    h: '/',
    a: '/archives/',
    t: '/tags/',
    n: '/now/',
    m: '/moments/',
  };
  const target = routes[key.toLowerCase()];
  return target ? available.get(root.replace(/\/$/, '') + target) : undefined;
}
