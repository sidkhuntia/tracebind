import { createElement } from 'react';
import { act } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommitPage, MatchCandidate } from '../../src/resolvers/types';
import type { CommitRow } from '../../src/shared/types';
import { all, button, flush, has, press, render, row, texts, textOf, withSuggestion } from './helpers';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@forge/bridge', async (importOriginal) => ({ ...(await importOriginal<object>()), invoke }));
(globalThis as { __bridge?: unknown }).__bridge = { callBridge: vi.fn() };

const { CommitTab } = await import('../../src/frontend/project-page/CommitTab');
const { BulkLinkModal } = await import('../../src/frontend/project-page/BulkLinkModal');
const { chunk, linkInChunks, summarize } = await import('../../src/frontend/project-page/bulk');
const { useScanWatch } = await import('../../src/frontend/project-page/useScanWatch');

const ok = <T>(data: T) => ({ ok: true as const, data });

function candidate(n: number, extra: Partial<MatchCandidate> = {}): MatchCandidate {
  return {
    id: `acme:shop:${String(n).padStart(7, '0')}`,
    shortHash: String(n).padStart(7, '0'),
    firstLine: `Commit ${n}`,
    authorName: 'Dev',
    issueKey: `SHOP-${n}`,
    summary: `Issue ${n}`,
    confidence: 90,
    reason: 'Matches',
    source: 'llm',
    ...extra,
  };
}

// Pretends to be the backend: the list shrinks as commits are linked or waived.
function fakeBackend(initial: CommitRow[]) {
  let rows = [...initial];
  const calls: Array<{ name: string; payload: Record<string, unknown> }> = [];
  invoke.mockImplementation(async (name: string, payload: Record<string, unknown> = {}) => {
    calls.push({ name, payload });
    if (name === 'listCommits') return ok<CommitPage>({ rows });
    if (name === 'ignoreCommit' || name === 'linkCommit') {
      rows = rows.filter((r) => r.id !== payload.id);
      return ok({});
    }
    if (name === 'restoreCommit') return ok({});
    return { ok: false, error: `unexpected ${name}` };
  });
  return calls;
}

beforeEach(() => invoke.mockReset());
afterEach(() => vi.useRealTimers());

describe('CommitTab', () => {
  it('links straight to the suggestion without opening a dialog', async () => {
    const calls = fakeBackend([row('aaaaaaa1', withSuggestion(90)), row('bbbbbbb2')]);
    const onChanged = vi.fn();
    const r = render(createElement(CommitTab, { tab: 'untracked', onChanged }));
    await flush();
    press(button(r, 'Link to SHOP-1'));
    await flush();
    expect(calls).toContainEqual({ name: 'linkCommit', payload: { id: 'aaaaaaa1', issueKey: 'SHOP-1' } });
    expect(all(r, 'Modal')).toHaveLength(0);
    expect(onChanged).toHaveBeenCalled();
    expect(button(r, 'Link to SHOP-1')).toBeUndefined();
  });

  it('waives with a reason and note, then offers Undo', async () => {
    const calls = fakeBackend([row('aaaaaaa1'), row('bbbbbbb2')]);
    const r = render(createElement(CommitTab, { tab: 'untracked', onChanged: () => {} }));
    await flush();
    press(button(r, 'Waive'));
    expect(all(r, 'Modal')).toHaveLength(1);

    const options = all(r, 'Select').find((s) => s.props.inputId === 'waive-reason')?.props.options as Array<{ label: string }>;
    expect(options.map((o) => o.label)).toEqual(['Dependency update', 'Docs only', 'Revert', 'Build or config', 'Tests only', 'Other']);
    act(() => all(r, 'Select').find((s) => s.props.inputId === 'waive-reason')?.props.onChange({ value: 'docs' }));
    act(() => all(r, 'TextArea')[0].props.onChange({ target: { value: 'README only' } }));
    expect(has(r, 'Text', '189 characters left')).toBe(true);

    press(button(r, 'Waive commit'));
    await flush();
    expect(calls).toContainEqual({ name: 'ignoreCommit', payload: { id: 'aaaaaaa1', reason: 'docs', note: 'README only' } });
    expect(all(r, 'Modal')).toHaveLength(0);
    expect(all(r, 'SectionMessage')[0].props.title).toBe('Waived aaaaaaa');

    press(button(r, 'Undo'));
    await flush();
    expect(calls).toContainEqual({ name: 'restoreCommit', payload: { id: 'aaaaaaa1' } });
    expect(all(r, 'SectionMessage')).toHaveLength(0);
  });

  it('does not send a note when it is empty', async () => {
    const calls = fakeBackend([row('aaaaaaa1')]);
    const r = render(createElement(CommitTab, { tab: 'untracked', onChanged: () => {} }));
    await flush();
    press(button(r, 'Waive'));
    press(button(r, 'Waive commit'));
    await flush();
    expect(calls).toContainEqual({ name: 'ignoreCommit', payload: { id: 'aaaaaaa1', reason: 'other' } });
  });

  it('filters loaded rows by status and search, and shows an empty state', async () => {
    fakeBackend([
      row('aaaaaaa1', { firstLine: 'Fix checkout' }),
      row('bbbbbbb2', { firstLine: 'Bump deps', agent: 'Dependabot' }),
      row('ccccccc3', { status: 'mistyped', badKeys: ['SHP-1'] }),
    ]);
    const r = render(createElement(CommitTab, { tab: 'untracked', onChanged: () => {} }));
    await flush();
    const shown = () => all(r, 'Link').filter((l) => String(l.props.href).includes('bitbucket.org')).map(textOf);
    expect(shown()).toEqual(['aaaaaaa', 'bbbbbbb', 'ccccccc']);

    act(() => all(r, 'Select').find((s) => s.props.inputId === 'status-filter')?.props.onChange({ value: 'agent' }));
    expect(shown()).toEqual(['bbbbbbb']);

    act(() => all(r, 'Select').find((s) => s.props.inputId === 'status-filter')?.props.onChange({ value: 'all' }));
    act(() => all(r, 'Textfield').find((t) => t.props.name === 'commit-search')?.props.onChange({ target: { value: 'checkout' } }));
    expect(shown()).toEqual(['aaaaaaa']);

    act(() => all(r, 'Textfield').find((t) => t.props.name === 'commit-search')?.props.onChange({ target: { value: 'nothing here' } }));
    expect(all(r, 'EmptyState')[0].props.header).toBe('No matching commits');
    expect(all(r, 'DynamicTable')).toHaveLength(0);
  });

  it('shows the bulk review button only when matches are ready', async () => {
    fakeBackend([row('aaaaaaa1')]);
    const none = render(createElement(CommitTab, { tab: 'untracked', readyToLink: 0, onChanged: () => {} }));
    await flush();
    expect(texts(none, 'Button').some((t) => t.startsWith('Review'))).toBe(false);
    const some = render(createElement(CommitTab, { tab: 'untracked', readyToLink: 4, onChanged: () => {} }));
    await flush();
    expect(button(some, 'Review 4 ready matches')?.props.appearance).toBe('primary');
    const one = render(createElement(CommitTab, { tab: 'untracked', readyToLink: 1, onChanged: () => {} }));
    await flush();
    expect(button(one, 'Review 1 ready match')).toBeDefined();
  });

  it('reloads the list when refreshKey changes', async () => {
    const calls = fakeBackend([row('aaaaaaa1')]);
    const r = render(createElement(CommitTab, { tab: 'untracked', refreshKey: 0, onChanged: () => {} }));
    await flush();
    const before = calls.filter((c) => c.name === 'listCommits').length;
    act(() => r.update(createElement(CommitTab, { tab: 'untracked', refreshKey: 1, onChanged: () => {} })));
    await flush();
    expect(calls.filter((c) => c.name === 'listCommits').length).toBe(before + 1);
  });

  it('shows an empty state on tabs without rows', async () => {
    fakeBackend([]);
    const r = render(createElement(CommitTab, { tab: 'ignored', onChanged: () => {} }));
    await flush();
    expect(all(r, 'EmptyState')[0].props.header).toBe('No waived commits');
  });
});

describe('BulkLinkModal', () => {
  it('lists candidates pre-ticked and links the selected ones', async () => {
    const candidates = [candidate(1), candidate(2, { agent: 'Claude Code' }), candidate(3)];
    invoke.mockImplementation(async (name: string, payload: { items?: Array<{ id: string }> }) => {
      if (name === 'listMatchCandidates') return ok(candidates);
      if (name === 'bulkLink') return ok({ results: payload.items!.map((i) => ({ id: i.id, ok: true, issueKey: 'X-1' })) });
      return { ok: false, error: 'unexpected' };
    });
    const onDone = vi.fn();
    const r = render(createElement(BulkLinkModal, { onClose: () => {}, onDone }));
    await flush();

    expect(all(r, 'Checkbox').map((c) => c.props.isChecked)).toEqual([true, true, true]);
    expect(has(r, 'Lozenge', 'Claude Code')).toBe(true);
    expect(button(r, 'Link selected (3)')).toBeDefined();

    // Toggling rows changes the footer and keeps the table rendering (no hook-order errors).
    act(() => all(r, 'Checkbox')[0].props.onChange());
    expect(button(r, 'Link selected (2)')).toBeDefined();
    press(button(r, 'Select none'));
    expect(button(r, 'Link selected (0)')?.props.isDisabled).toBe(true);
    press(button(r, 'Select all'));

    press(button(r, 'Link selected (3)'));
    await flush();
    const bulkCalls = invoke.mock.calls.filter(([name]) => name === 'bulkLink');
    expect(bulkCalls).toHaveLength(1);
    expect(bulkCalls[0][1].items).toEqual(candidates.map((c) => ({ id: c.id, issueKey: c.issueKey })));
    expect(has(r, 'Text', 'Linked 3 commits.')).toBe(true);
    press(button(r, 'Close'));
    expect(onDone).toHaveBeenCalled();
  });

  it('sends 30 selected commits as chunks of 25 and 5, and reports failures', async () => {
    const candidates = Array.from({ length: 30 }, (_, i) => candidate(i + 1));
    invoke.mockImplementation(async (name: string, payload: { items?: Array<{ id: string }> }) => {
      if (name === 'listMatchCandidates') return ok(candidates);
      if (name === 'bulkLink') {
        return ok({
          results: payload.items!.map((i) =>
            i.id === candidates[29].id ? { id: i.id, ok: false, error: 'That commit is already resolved or waived.' } : { id: i.id, ok: true, issueKey: 'X-1' },
          ),
        });
      }
      return { ok: false, error: 'unexpected' };
    });
    const r = render(createElement(BulkLinkModal, { onClose: () => {}, onDone: () => {} }));
    await flush();
    press(button(r, 'Link selected (30)'));
    await flush();
    const sizes = invoke.mock.calls.filter(([name]) => name === 'bulkLink').map(([, p]) => p.items.length);
    expect(sizes).toEqual([25, 5]);
    expect(has(r, 'Text', 'Linked 29 commits. 1 failed: 0000030: That commit is already resolved or waived.')).toBe(true);
    expect(all(r, 'SectionMessage')[0].props.appearance).toBe('warning');
  });

  it('shows an error when candidates cannot load', async () => {
    invoke.mockResolvedValue({ ok: false, error: 'Nope' });
    const r = render(createElement(BulkLinkModal, { onClose: () => {}, onDone: () => {} }));
    await flush();
    expect(has(r, 'Text', 'Nope')).toBe(true);
  });
});

describe('bulk helpers', () => {
  it('chunks lists', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 25)).toEqual([]);
  });

  it('keeps going when one whole request fails', async () => {
    const items = Array.from({ length: 26 }, (_, i) => candidate(i + 1));
    invoke
      .mockResolvedValueOnce({ ok: false, error: 'Jira is down' })
      .mockResolvedValueOnce(ok({ results: [{ id: items[25].id, ok: true, issueKey: 'SHOP-26' }] }));
    const outcome = await linkInChunks(items);
    expect(outcome.linked).toBe(1);
    expect(outcome.failures).toHaveLength(25);
    expect(summarize(outcome, {})).toContain('25 failed:');
    expect(summarize(outcome, {})).toContain('and 22 more.');
  });
});

describe('useScanWatch', () => {
  // Advances fake time and lets the poll promise settle, as the real timers would between ticks.
  const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  function Probe({ running, poll, onFinished }: { running: boolean; poll: () => void; onFinished: () => void }) {
    const watch = useScanWatch(running, poll, onFinished);
    return createElement('Probe', { onClick: watch.watch });
  }

  it('polls every 4 seconds while running, then reports the finish once and stops', async () => {
    vi.useFakeTimers();
    const poll = vi.fn().mockResolvedValue(undefined);
    const onFinished = vi.fn();
    const r = render(createElement(Probe, { running: true, poll, onFinished }));
    await advance(4000);
    await advance(4000);
    expect(poll).toHaveBeenCalledTimes(2);
    act(() => r.update(createElement(Probe, { running: false, poll, onFinished })));
    expect(onFinished).toHaveBeenCalledTimes(1);
    await advance(20_000);
    expect(poll).toHaveBeenCalledTimes(2);
  });

  it('stops polling on unmount', async () => {
    vi.useFakeTimers();
    const poll = vi.fn().mockResolvedValue(undefined);
    const r = render(createElement(Probe, { running: true, poll, onFinished: () => {} }));
    act(() => r.unmount());
    await advance(20_000);
    expect(poll).not.toHaveBeenCalled();
  });

  it('watches for a while after a scan is queued even if it is not running yet', async () => {
    vi.useFakeTimers();
    const poll = vi.fn().mockResolvedValue(undefined);
    const onFinished = vi.fn();
    const r = render(createElement(Probe, { running: false, poll, onFinished }));
    await advance(10_000);
    expect(poll).not.toHaveBeenCalled();
    press(r.root.findByType('Probe' as never));
    await advance(8000);
    expect(poll).toHaveBeenCalledTimes(2);
    await advance(30_000);
    expect(onFinished).toHaveBeenCalledTimes(1);
    const polled = poll.mock.calls.length;
    await advance(20_000);
    expect(poll).toHaveBeenCalledTimes(polled);
  });
});
