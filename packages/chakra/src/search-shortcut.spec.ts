import { describe, expect, it } from 'vitest';
import {
  getSearchShortcutLabel,
  matchesSearchShortcut,
} from './search-shortcut.js';
import type { DocsShortcutKeyboardEvent } from './search-shortcut.js';

function keydown(
  key: string,
  init: Partial<DocsShortcutKeyboardEvent> = {},
): DocsShortcutKeyboardEvent {
  return {
    altKey: false,
    ctrlKey: false,
    defaultPrevented: false,
    key,
    metaKey: false,
    preventDefault: () => undefined,
    shiftKey: false,
    ...init,
  };
}

describe('getSearchShortcutLabel', () => {
  it.each([
    ['mod+k', '⌘K', 'Ctrl K'],
    ['mod+shift+f', '⇧⌘F', 'Ctrl Shift F'],
    ['mod+/', '⌘/', 'Ctrl /'],
    ['/', '/', '/'],
  ] as const)('labels %s as %s or %s', (shortcut, apple, other) => {
    expect(getSearchShortcutLabel(shortcut, true)).toBe(apple);
    expect(getSearchShortcutLabel(shortcut, false)).toBe(other);
  });
});

describe('matchesSearchShortcut', () => {
  it('accepts Command or Control for mod, and rejects extra modifiers', () => {
    expect(
      matchesSearchShortcut(keydown('k', { metaKey: true }), 'mod+k'),
    ).toBe(true);
    expect(
      matchesSearchShortcut(keydown('K', { ctrlKey: true }), 'mod+k'),
    ).toBe(true);
    expect(matchesSearchShortcut(keydown('k'), 'mod+k')).toBe(false);
    for (const extra of [{ altKey: true }, { shiftKey: true }]) {
      expect(
        matchesSearchShortcut(
          keydown('k', { metaKey: true, ...extra }),
          'mod+k',
        ),
      ).toBe(false);
    }
  });

  it('requires Shift when the shortcut names it', () => {
    const event = keydown('F', { ctrlKey: true, shiftKey: true });
    expect(matchesSearchShortcut(event, 'mod+shift+f')).toBe(true);
    expect(matchesSearchShortcut(event, 'mod+f')).toBe(false);
  });

  it('matches a slash typed with Shift, but not while typing in a field', () => {
    expect(matchesSearchShortcut(keydown('/'), '/')).toBe(true);
    expect(matchesSearchShortcut(keydown('/', { shiftKey: true }), '/')).toBe(
      true,
    );
    expect(matchesSearchShortcut(keydown('/', { ctrlKey: true }), '/')).toBe(
      false,
    );
    for (const target of [
      { tagName: 'INPUT' },
      { tagName: 'TEXTAREA' },
      { tagName: 'DIV', isContentEditable: true },
    ]) {
      expect(matchesSearchShortcut(keydown('/', { target }), '/')).toBe(false);
      expect(
        matchesSearchShortcut(keydown('k', { metaKey: true, target }), 'mod+k'),
      ).toBe(true);
    }
  });
});
