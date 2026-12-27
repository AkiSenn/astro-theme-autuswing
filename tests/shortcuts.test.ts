import test from 'node:test';
import assert from 'node:assert/strict';
import { isEditableTarget, resolveChordTarget } from '../src/lib/shortcuts-logic';

test('isEditableTarget detects form fields and contenteditable nodes safely', () => {
  assert.equal(isEditableTarget(null), false);
  assert.equal(isEditableTarget({ tagName: 'DIV' } as unknown as EventTarget), false);
  assert.equal(isEditableTarget({ tagName: 'INPUT' } as unknown as EventTarget), true);
  assert.equal(isEditableTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget), true);
  assert.equal(isEditableTarget({ tagName: 'SELECT' } as unknown as EventTarget), true);
  assert.equal(
    isEditableTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget),
    true,
  );
});

test('resolveChordTarget maps g-chords only to routes present in current site navigation', () => {
  const personalNav = new Map([
    ['/', '/'],
    ['/archives/', '/archives/'],
    ['/tags/', '/tags/'],
    ['/now/', '/now/'],
    ['/moments/', '/moments/'],
  ]);
  assert.equal(resolveChordTarget('h', personalNav), '/');
  assert.equal(resolveChordTarget('A', personalNav), '/archives/');
  assert.equal(resolveChordTarget('n', personalNav), '/now/');
  assert.equal(resolveChordTarget('m', personalNav), '/moments/');
  assert.equal(resolveChordTarget('z', personalNav), undefined);

  const mounted = new Map([['/blog/archives/', '/blog/archives/']]);
  assert.equal(resolveChordTarget('a', mounted, '/blog/'), '/blog/archives/');
  assert.equal(resolveChordTarget('a', personalNav, '/blog/'), undefined);

  const starterNav = new Map([
    ['/', '/'],
    ['/archives/', '/archives/'],
  ]);
  assert.equal(resolveChordTarget('n', starterNav), undefined);
  assert.equal(resolveChordTarget('m', starterNav), undefined);
});
