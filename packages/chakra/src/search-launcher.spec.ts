// @vitest-environment jsdom
// @vitest-environment-options {"pretendToBeVisual":true}

import { act, createElement, StrictMode } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import * as ChakraRuntime from '@chakra-ui/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocsSearch, DocsSearchProvider, useDocsSearch } from './index.js';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const { ChakraProvider, defaultSystem } = ChakraRuntime as unknown as {
  ChakraProvider: ComponentType<{ value: unknown; children?: ReactNode }>;
  defaultSystem: unknown;
};

const macUserAgent =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';
const windowsUserAgent =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const records = [
  {
    id: 'install',
    route: '/docs/install',
    title: 'Install',
    text: 'Install it',
    headings: [],
    tags: ['CLI', 'Setup'],
  },
];

let container: HTMLDivElement;
let root: Root | undefined;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: false,
    media,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal('CSS', { escape: (value: string) => value });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    window.setTimeout(() => callback(performance.now()), 0),
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) =>
    window.clearTimeout(id),
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {
        /* No layout in jsdom. */
      }
      unobserve() {
        /* No layout in jsdom. */
      }
      disconnect() {
        /* No layout in jsdom. */
      }
    },
  );
  // The dialog's focus trap checks visibility; jsdom has no layout boxes.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    { width: 100, height: 30 },
  ] as unknown as DOMRectList);
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function app(...children: ReactNode[]) {
  return createElement(ChakraProvider, { value: defaultSystem }, ...children);
}

async function settle() {
  await act(async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
}

async function render(...children: ReactNode[]) {
  root ??= createRoot(container);
  await act(async () => root?.render(app(...children)));
}

async function press(
  key: string,
  init: KeyboardEventInit = {},
  target: Element = document.body,
) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  await act(async () => {
    target.dispatchEvent(event);
  });
  await settle();
  return event;
}

function openDialogs() {
  return document.querySelectorAll('[role="dialog"][data-state="open"]');
}

function inputPlaceholder() {
  return document
    .querySelector('[role="dialog"][data-state="open"] input')
    ?.getAttribute('placeholder');
}

function OpenButton() {
  const { open } = useDocsSearch();
  return createElement('button', { id: 'open-search', onClick: open }, 'Find');
}

async function clickOpenButton() {
  const button = document.querySelector<HTMLButtonElement>('#open-search');
  if (!button) throw new Error('Expected the open button');
  button.focus();
  await act(async () => button.click());
  await settle();
  return button;
}

describe('DocsSearchProvider', () => {
  it('opens the dialog from another component and returns focus to its button', async () => {
    await render(
      createElement(
        DocsSearchProvider,
        null,
        createElement(DocsSearch, { records }),
        createElement(OpenButton),
      ),
    );

    const button = await clickOpenButton();
    expect(openDialogs()).toHaveLength(1);
    const input = document.querySelector('[role="combobox"]');
    expect(document.activeElement).toBe(input);

    await press('Escape', {}, input as Element);
    expect(openDialogs()).toHaveLength(0);
    expect(document.activeElement).toBe(button);
  });

  it('adds one keyboard listener for any number of searches', async () => {
    const addEventListener = vi.spyOn(window, 'addEventListener');
    await render(
      createElement(
        DocsSearchProvider,
        null,
        createElement(DocsSearch, { records }),
        createElement(DocsSearch, { records }),
      ),
    );

    expect(
      addEventListener.mock.calls.filter(([type]) => type === 'keydown'),
    ).toHaveLength(1);
  });

  it('opens only the first search, however it is triggered or repeated', async () => {
    await render(
      createElement(
        StrictMode,
        null,
        createElement(
          DocsSearchProvider,
          null,
          createElement(DocsSearch, { placeholder: 'Empty', records: [] }),
          createElement(DocsSearch, { placeholder: 'First', records }),
          createElement(DocsSearch, { placeholder: 'Second', records }),
          createElement(OpenButton),
        ),
      ),
    );

    await press('k', { metaKey: true });
    const repeated = await press('k', { metaKey: true });
    await clickOpenButton();

    expect(repeated.defaultPrevented).toBe(true);
    expect(openDialogs()).toHaveLength(1);
    expect(inputPlaceholder()).toBe('First');
  });

  it('does not stack a dialog on one opened from its own trigger', async () => {
    await render(
      createElement(
        DocsSearchProvider,
        null,
        createElement(DocsSearch, { placeholder: 'First', records }),
        createElement(DocsSearch, { placeholder: 'Second', records }),
      ),
    );

    const [, second] = container.querySelectorAll('button');
    await act(async () => second.click());
    await settle();
    await press('k', { ctrlKey: true });

    expect(openDialogs()).toHaveLength(1);
    expect(inputPlaceholder()).toBe('Second');
  });

  it('hands over to the next search when the first unmounts', async () => {
    const tree = (showFirst: boolean) =>
      createElement(
        DocsSearchProvider,
        null,
        showFirst
          ? createElement(DocsSearch, {
              key: 'first',
              placeholder: 'First',
              records,
            })
          : null,
        createElement(DocsSearch, {
          key: 'second',
          placeholder: 'Second',
          records,
        }),
        createElement(OpenButton, { key: 'button' }),
      );
    await render(tree(true));
    await render(tree(false));
    await clickOpenButton();

    expect(inputPlaceholder()).toBe('Second');
  });

  it('leaves the browser shortcut alone when there is nothing to search', async () => {
    await render(
      createElement(DocsSearchProvider, null, createElement(OpenButton)),
    );

    expect((await press('k', { metaKey: true })).defaultPrevented).toBe(false);
    await clickOpenButton();
    expect(openDialogs()).toHaveLength(0);
  });

  it('explains a missing provider', () => {
    expect(() => renderToString(app(createElement(OpenButton)))).toThrow(
      'useDocsSearch must be used inside DocsSearchProvider.',
    );
  });
});

describe('DocsSearch without a provider', () => {
  it('keeps its own shortcut and stays open when it repeats', async () => {
    await render(createElement(DocsSearch, { records }));
    await press('k', { ctrlKey: true });
    await press('k', { ctrlKey: true });
    expect(openDialogs()).toHaveLength(1);
  });

  it('opens one dialog when several searches share a page', async () => {
    await render(
      createElement(DocsSearch, { records }),
      createElement(DocsSearch, { records }),
    );
    await press('k', { metaKey: true });
    await press('k', { metaKey: true });
    expect(openDialogs()).toHaveLength(1);
  });
});

describe('DocsSearch shortcut', () => {
  it.each([
    ['macOS', macUserAgent, '⌘K'],
    ['Windows', windowsUserAgent, 'Ctrl K'],
  ])(
    'hydrates cleanly and then shows the %s label',
    async (_platform, userAgent, label) => {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
      const node = app(createElement(DocsSearch, { records }));
      container.innerHTML = renderToString(node);
      expect(container.querySelector('kbd')?.textContent).toBe('⌘K');

      const onRecoverableError = vi.fn();
      const consoleError = vi.spyOn(console, 'error');
      await act(async () => {
        root = hydrateRoot(container, node, { onRecoverableError });
      });

      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(consoleError).not.toHaveBeenCalled();
      expect(container.querySelector('kbd')?.textContent).toBe(label);
    },
  );

  it('changes the label and the key together', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(windowsUserAgent);
    await render(
      createElement(DocsSearch, { records, shortcut: 'mod+shift+f' }),
    );
    expect(container.querySelector('kbd')?.textContent).toBe('Ctrl Shift F');

    expect((await press('k', { ctrlKey: true })).defaultPrevented).toBe(false);
    expect(openDialogs()).toHaveLength(0);
    await press('F', { ctrlKey: true, shiftKey: true });
    expect(openDialogs()).toHaveLength(1);
  });

  it('turns off the label and the key, but not open()', async () => {
    await render(
      createElement(
        DocsSearchProvider,
        null,
        createElement(DocsSearch, { records, shortcut: false }),
        createElement(OpenButton),
      ),
    );
    expect(container.querySelector('kbd')).toBeNull();

    expect((await press('k', { metaKey: true })).defaultPrevented).toBe(false);
    expect(openDialogs()).toHaveLength(0);
    await clickOpenButton();
    expect(openDialogs()).toHaveLength(1);
  });
});

describe('DocsSearch getResultBadge', () => {
  function badges() {
    return [...document.querySelectorAll('.chakra-badge')].map(
      (badge) => badge.textContent,
    );
  }

  it('shows the first tag by default', async () => {
    await render(createElement(DocsSearch, { records }));
    await press('k', { metaKey: true });
    expect(badges()).toEqual(['CLI']);
  });

  it('uses the returned badge, and omits it when nothing is returned', async () => {
    const getResultBadge = vi.fn((record: { id: string }) =>
      record.id === 'install' ? 'Guide' : undefined,
    );
    await render(
      createElement(DocsSearch, {
        getResultBadge,
        records: [...records, { ...records[0], id: 'other', title: 'Other' }],
      }),
    );
    await press('k', { metaKey: true });
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(2);
    expect(badges()).toEqual(['Guide']);
    expect(getResultBadge).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'install', tags: ['CLI', 'Setup'] }),
    );
  });
});
