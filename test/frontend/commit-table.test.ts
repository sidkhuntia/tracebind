import { createElement } from 'react';
import { act } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import type { CommitRow } from '../../src/shared/types';
import { all, button, has, render, row, texts, withSuggestion } from './helpers';

// @forge/bridge looks for the host's bridge on globalThis when it loads. Provide a stub so the real
// UI Kit DynamicTable (the code that caused the bug) can run in Node. No call reaches it in this test.
(globalThis as { __bridge?: unknown }).__bridge = { callBridge: vi.fn() };

const { CommitTable } = await import('../../src/frontend/project-page/CommitTable');

const noop = () => {};
const props = (rows: CommitRow[], over: Record<string, unknown> = {}) => ({
  tab: 'untracked' as const,
  rows,
  onWaive: noop,
  onRestore: noop,
  onLink: noop,
  onLinkTo: noop,
  onCreate: noop,
  ...over,
});

describe('CommitTable', () => {
  // Regression: linking, waiving or creating a ticket removes a row. When cells held their own
  // hooks, DynamicTable ran them as its own hooks and React threw "Rendered fewer hooks than expected",
  // which blanked the whole project page.
  it('re-renders when rows are removed or added', () => {
    const renderer = render(createElement(CommitTable, props([row('aaaaaaa1'), row('bbbbbbb2'), row('ccccccc3')])));
    expect(() => act(() => renderer.update(createElement(CommitTable, props([row('bbbbbbb2'), row('ccccccc3')]))))).not.toThrow();
    expect(() => act(() => renderer.update(createElement(CommitTable, props([row('bbbbbbb2'), row('ccccccc3'), row('ddddddd4'), row('eeeeeee5')]))))).not.toThrow();
  });

  it('keeps hook order when rows with suggestions, agents and waive notes come and go', () => {
    const rich = (id: string) => row(id, { ...withSuggestion(90), agent: 'Claude Code', flagReason: 'No Jira key in the commit message' });
    const plain = (id: string) => row(id);
    const renderer = render(createElement(CommitTable, props([rich('aaaaaaa1'), plain('bbbbbbb2'), rich('ccccccc3')])));
    expect(() => act(() => renderer.update(createElement(CommitTable, props([plain('bbbbbbb2')]))))).not.toThrow();
    expect(() => act(() => renderer.update(createElement(CommitTable, props([]))))).not.toThrow();
    expect(() => act(() => renderer.update(createElement(CommitTable, props([rich('ddddddd4'), rich('eeeeeee5'), plain('fffffff6'), rich('ggggggg7')]))))).not.toThrow();
    expect(() => act(() => renderer.update(createElement(CommitTable, props([row('hhhhhhh8', { status: 'mistyped', badKeys: ['SHP-1'] })], { tab: 'ignored' }))))).not.toThrow();
  });

  describe('suggested issue cell', () => {
    it('shows the key as a link, a confidence lozenge, the source and the reason', () => {
      const renderer = render(createElement(CommitTable, props([row('aaaaaaa1', withSuggestion(90))])));
      const keyLink = all(renderer, 'Link').find((l) => l.props.href === '/browse/SHOP-1');
      expect(keyLink).toBeDefined();
      expect(has(renderer, 'Lozenge', '90%')).toBe(true);
      expect(texts(renderer, 'Text')).toContain('AI match · Shares "checkout"');
    });

    it.each([
      [90, 'success'],
      [85, 'success'],
      [70, 'moved'],
      [60, 'moved'],
      [40, 'default'],
    ])('uses the %i%% confidence appearance %s', (confidence, appearance) => {
      const renderer = render(createElement(CommitTable, props([row('aaaaaaa1', withSuggestion(confidence))])));
      const lozenge = all(renderer, 'Lozenge').find((l) => l.children.join('') === `${confidence}%`);
      expect(lozenge?.props.appearance).toBe(appearance);
    });

    it('labels keyword matches', () => {
      const renderer = render(createElement(CommitTable, props([row('aaaaaaa1', { ...withSuggestion(70), suggestionSource: 'heuristic' })])));
      expect(texts(renderer, 'Text')).toContain('Keyword match · Shares "checkout"');
    });

    it('says when no match was found and offers Suggest when nothing is cached', () => {
      const none = render(createElement(CommitTable, props([row('aaaaaaa1', { suggestionCount: 0 })])));
      expect(has(none, 'Text', 'No match found')).toBe(true);
      const uncached = render(createElement(CommitTable, props([row('aaaaaaa1')])));
      expect(button(uncached, 'Suggest')).toBeDefined();
    });
  });

  describe('actions', () => {
    it('links straight to the suggestion at 60% or more and keeps the dialog as Other issue…', () => {
      const onLinkTo = vi.fn();
      const onLink = vi.fn();
      const r = row('aaaaaaa1', withSuggestion(72));
      const renderer = render(createElement(CommitTable, props([r], { onLinkTo, onLink })));
      const primary = button(renderer, 'Link to SHOP-1');
      expect(primary?.props.appearance).toBe('primary');
      act(() => primary?.props.onClick());
      expect(onLinkTo).toHaveBeenCalledWith(r, 'SHOP-1');
      act(() => button(renderer, 'Other issue…')?.props.onClick());
      expect(onLink).toHaveBeenCalledWith(r);
    });

    it('has no one-click button below 60%', () => {
      const renderer = render(createElement(CommitTable, props([row('aaaaaaa1', withSuggestion(59))])));
      expect(texts(renderer, 'Button').some((label) => label.startsWith('Link to'))).toBe(false);
      expect(button(renderer, 'Link')).toBeDefined();
      expect(button(renderer, 'Other issue…')).toBeUndefined();
    });

    it('links a mistyped key to its hint in one click when there is no confident suggestion', () => {
      const onLinkTo = vi.fn();
      const r = row('aaaaaaa1', { status: 'mistyped', badKeys: ['shop-3'], keyHint: 'SHOP-3' });
      const renderer = render(createElement(CommitTable, props([r], { onLinkTo })));
      act(() => button(renderer, 'Link to SHOP-3')?.props.onClick());
      expect(onLinkTo).toHaveBeenCalledWith(r, 'SHOP-3');
      expect(button(renderer, 'Other issue…')).toBeDefined();
    });

    it('offers Waive instead of Ignore', () => {
      const onWaive = vi.fn();
      const r = row('aaaaaaa1');
      const renderer = render(createElement(CommitTable, props([r], { onWaive })));
      expect(button(renderer, 'Ignore')).toBeUndefined();
      act(() => button(renderer, 'Waive')?.props.onClick());
      expect(onWaive).toHaveBeenCalledWith(r);
    });

    it('disables the row actions while that row is busy', () => {
      const r = row('aaaaaaa1', withSuggestion(90));
      const renderer = render(createElement(CommitTable, props([r], { busyId: r.id })));
      expect(button(renderer, 'Linking…')?.props.isDisabled).toBe(true);
      expect(button(renderer, 'Waive')?.props.isDisabled).toBe(true);
    });
  });

  describe('status and author cells', () => {
    it('shows why a commit was flagged under the status lozenge', () => {
      const renderer = render(createElement(CommitTable, props([row('aaaaaaa1', { flagReason: 'No Jira key in the commit message' })])));
      expect(has(renderer, 'Lozenge', 'No key')).toBe(true);
      expect(has(renderer, 'Text', 'No Jira key in the commit message')).toBe(true);
    });

    it('shows a mistyped key lozenge with its reason', () => {
      const renderer = render(createElement(CommitTable, props([row('aaaaaaa1', { status: 'mistyped', badKeys: ['SHP-4'], flagReason: '“SHP-4” isn\'t a valid key. Did you mean SHOP-4?' })])));
      expect(has(renderer, 'Lozenge', 'Mistyped: SHP-4')).toBe(true);
      expect(texts(renderer, 'Text').some((t) => t.includes('Did you mean SHOP-4?'))).toBe(true);
    });

    it('shows an agent lozenge next to the author only for agent commits', () => {
      const agent = render(createElement(CommitTable, props([row('aaaaaaa1', { agent: 'Claude Code' })])));
      expect(has(agent, 'Lozenge', 'Claude Code')).toBe(true);
      const human = render(createElement(CommitTable, props([row('aaaaaaa1')])));
      expect(has(human, 'Lozenge', 'Claude Code')).toBe(false);
    });
  });

  describe('ignored tab', () => {
    it('shows the waive reason label and note, and restores', () => {
      const onRestore = vi.fn();
      const r = row('aaaaaaa1', { resolution: 'ignored', waiveReason: 'dependency', waiveNote: 'Bumps lodash' });
      const renderer = render(createElement(CommitTable, props([r], { tab: 'ignored', onRestore })));
      expect(has(renderer, 'Lozenge', 'Dependency update')).toBe(true);
      expect(has(renderer, 'Text', 'Bumps lodash')).toBe(true);
      act(() => button(renderer, 'Restore')?.props.onClick());
      expect(onRestore).toHaveBeenCalledWith(r);
    });

    it('handles older ignored commits that have no reason', () => {
      const renderer = render(createElement(CommitTable, props([row('aaaaaaa1', { resolution: 'ignored' })], { tab: 'ignored' })));
      expect(has(renderer, 'Text', 'No reason recorded')).toBe(true);
    });
  });
});
