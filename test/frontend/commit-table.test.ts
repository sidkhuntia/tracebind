import { createElement } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import type { CommitRow } from '../../src/shared/types';

// @forge/bridge looks for the host's bridge on globalThis when it loads. Provide a stub so the real
// UI Kit DynamicTable (the code that caused the bug) can run in Node. No call reaches it in this test.
(globalThis as { __bridge?: unknown }).__bridge = { callBridge: vi.fn() };

const { CommitTable } = await import('../../src/frontend/project-page/CommitTable');

// Silences React's act() environment warning for this renderer.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function row(id: string): CommitRow {
  return {
    id,
    shortHash: id.slice(0, 7),
    url: `https://bitbucket.org/acme/shop/commits/${id}`,
    firstLine: `Commit ${id}`,
    authorName: 'Dev',
    date: '2026-12-01T00:00:00Z',
    status: 'nokey',
    badKeys: [],
    resolution: 'open',
    repo: 'acme/shop',
  };
}

const noop = () => {};
const props = (rows: CommitRow[]) => ({ tab: 'untracked' as const, rows, onIgnore: noop, onRestore: noop, onLink: noop, onCreate: noop });

describe('CommitTable', () => {
  // Regression: linking, ignoring or creating a ticket removes a row. When cells held their own
  // hooks, DynamicTable ran them as its own hooks and React threw "Rendered fewer hooks than expected",
  // which blanked the whole project page.
  it('re-renders when rows are removed or added', () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(createElement(CommitTable, props([row('aaaaaaa1'), row('bbbbbbb2'), row('ccccccc3')])));
    });
    expect(() => act(() => renderer.update(createElement(CommitTable, props([row('bbbbbbb2'), row('ccccccc3')]))))).not.toThrow();
    expect(() => act(() => renderer.update(createElement(CommitTable, props([row('bbbbbbb2'), row('ccccccc3'), row('ddddddd4'), row('eeeeeee5')]))))).not.toThrow();
  });
});
