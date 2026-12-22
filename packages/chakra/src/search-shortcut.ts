import { useSyncExternalStore } from 'react';

type DocsSearchShortcutLetter =
  | 'a'
  | 'b'
  | 'c'
  | 'd'
  | 'e'
  | 'f'
  | 'g'
  | 'h'
  | 'i'
  | 'j'
  | 'k'
  | 'l'
  | 'm'
  | 'n'
  | 'o'
  | 'p'
  | 'q'
  | 'r'
  | 's'
  | 't'
  | 'u'
  | 'v'
  | 'w'
  | 'x'
  | 'y'
  | 'z';

/** `mod` is Command or Control. `/` is ignored while the reader is typing in a field. */
export type DocsSearchShortcut =
  | `mod+${DocsSearchShortcutLetter}`
  | `mod+shift+${DocsSearchShortcutLetter}`
  | 'mod+/'
  | '/';

export const defaultSearchShortcut: DocsSearchShortcut = 'mod+k';

export interface DocsShortcutKeyboardEvent {
  altKey: boolean;
  ctrlKey: boolean;
  defaultPrevented: boolean;
  isComposing?: boolean;
  key: string;
  metaKey: boolean;
  preventDefault: () => void;
  shiftKey: boolean;
  target?: unknown;
}

function parseShortcut(shortcut: DocsSearchShortcut) {
  const parts = shortcut.split('+');
  return {
    key: parts[parts.length - 1],
    mod: parts.includes('mod'),
    shift: parts.includes('shift'),
  };
}

export function matchesSearchShortcut(
  event: DocsShortcutKeyboardEvent,
  shortcut: DocsSearchShortcut,
): boolean {
  const { key, mod, shift } = parseShortcut(shortcut);

  return (
    event.key.toLowerCase() === key &&
    (event.metaKey || event.ctrlKey) === mod &&
    !event.altKey &&
    // Some keyboard layouts need Shift to type a slash.
    (key === '/' || event.shiftKey === shift) &&
    (mod || !isEditableTarget(event.target))
  );
}

export function getSearchShortcutLabel(
  shortcut: DocsSearchShortcut,
  applePlatform: boolean,
): string {
  const { key, mod, shift } = parseShortcut(shortcut);
  const keyLabel = key.toUpperCase();

  return applePlatform
    ? `${shift ? '⇧' : ''}${mod ? '⌘' : ''}${keyLabel}`
    : [mod && 'Ctrl', shift && 'Shift', keyLabel].filter(Boolean).join(' ');
}

/**
 * True on the server and during hydration, so both render the same label. The
 * browser's own answer replaces it as soon as hydration finishes.
 */
export function useApplePlatform(): boolean {
  return useSyncExternalStore(subscribe, isApplePlatform, () => true);
}

function subscribe(): () => void {
  return () => undefined;
}

function isApplePlatform(): boolean {
  const { navigator } = globalThis as unknown as {
    navigator?: { userAgent?: string };
  };
  return /Macintosh|iPhone|iPad|iPod/.test(navigator?.userAgent ?? '');
}

function isEditableTarget(target: unknown): boolean {
  const element = target as
    { isContentEditable?: boolean; tagName?: string } | null | undefined;
  return (
    element?.isContentEditable === true ||
    /^(input|textarea|select)$/i.test(element?.tagName ?? '')
  );
}
