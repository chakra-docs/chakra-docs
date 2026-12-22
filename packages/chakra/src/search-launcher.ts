'use client';

import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import type { ReactNode } from 'react';
import { matchesSearchShortcut } from './search-shortcut.js';
import type {
  DocsSearchShortcut,
  DocsShortcutKeyboardEvent,
} from './search-shortcut.js';

export interface DocsSearchProviderProps {
  children?: ReactNode;
}

export interface DocsSearchControls {
  /**
   * Open the search dialog. The first mounted `DocsSearch` that has something
   * to search opens; nothing happens when there is none or one is already open.
   */
  open: () => void;
}

export interface DocsSearchDialogState {
  available: boolean;
  isOpen: boolean;
  open: () => void;
  shortcut: DocsSearchShortcut | false;
}

/** Returns the latest state, so registration doesn't depend on every render. */
type DocsSearchDialog = () => DocsSearchDialogState;

interface DocsSearchLauncher extends DocsSearchControls {
  register: (dialog: DocsSearchDialog) => () => void;
}

const DocsSearchLauncherContext = createContext<DocsSearchLauncher | null>(
  null,
);

/**
 * Shares one search dialog and one keyboard listener with everything inside
 * it. Render a `DocsSearch` anywhere below, then call `useDocsSearch().open()`
 * from any other component.
 */
export function DocsSearchProvider(props: DocsSearchProviderProps): ReactNode {
  const dialogs = useRef<readonly DocsSearchDialog[]>([]);
  const launcher = useMemo<DocsSearchLauncher>(
    () => ({
      open: () => openFirstDialog(dialogs.current.map((dialog) => dialog())),
      register: (dialog) => {
        dialogs.current = [...dialogs.current, dialog];
        return () => {
          dialogs.current = dialogs.current.filter((item) => item !== dialog);
        };
      },
    }),
    [],
  );

  useEffect(() => listenForSearchShortcut(() => dialogs.current), []);

  return createElement(
    DocsSearchLauncherContext.Provider,
    { value: launcher },
    props.children,
  );
}

export function useDocsSearch(): DocsSearchControls {
  const launcher = useContext(DocsSearchLauncherContext);

  if (!launcher) {
    throw new Error('useDocsSearch must be used inside DocsSearchProvider.');
  }

  return launcher;
}

/** Joins the nearest provider, or listens for the shortcut alone without one. */
export function useSearchDialogLauncher(state: DocsSearchDialogState): void {
  const launcher = useContext(DocsSearchLauncherContext);
  const latest = useRef(state);

  useEffect(() => {
    latest.current = state;
  });

  useEffect(() => {
    const dialog = () => latest.current;
    return launcher
      ? launcher.register(dialog)
      : listenForSearchShortcut(() => [dialog]);
  }, [launcher]);
}

function openFirstDialog(dialogs: readonly DocsSearchDialogState[]): void {
  if (dialogs.some((dialog) => dialog.isOpen)) return;
  dialogs.find((dialog) => dialog.available)?.open();
}

function listenForSearchShortcut(
  getDialogs: () => readonly DocsSearchDialog[],
): () => void {
  const target = globalThis as unknown as {
    addEventListener?: (
      type: string,
      listener: (event: DocsShortcutKeyboardEvent) => void,
    ) => void;
    removeEventListener?: (
      type: string,
      listener: (event: DocsShortcutKeyboardEvent) => void,
    ) => void;
  };

  function onKeyDown(event: DocsShortcutKeyboardEvent) {
    if (event.defaultPrevented || event.isComposing) return;

    const dialogs = getDialogs().map((dialog) => dialog());
    const matching = dialogs.filter(
      ({ available, shortcut }) =>
        available && shortcut && matchesSearchShortcut(event, shortcut),
    );
    if (matching.length === 0) return;

    event.preventDefault();
    if (!dialogs.some((dialog) => dialog.isOpen)) matching[0].open();
  }

  target.addEventListener?.('keydown', onKeyDown);
  return () => target.removeEventListener?.('keydown', onKeyDown);
}
