import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/ranking/suggest', () => ({ suggestForCommit: vi.fn(), loadSiblings: vi.fn() }));
vi.mock('../../src/storage/commits', () => ({ listByProject: vi.fn() }));

import { loadSiblings, suggestForCommit } from '../../src/ranking/suggest';
import { listByProject } from '../../src/storage/commits';
import { AUTO_SUGGEST_CAP, AUTO_SUGGEST_CONCURRENCY, autoSuggestBacklog, autoSuggestNewest, pickForAutoSuggest } from '../../src/scanner/auto-suggest';
import type { CommitRecord } from '../../src/shared/types';

function rec(n: number, over: Partial<CommitRecord> = {}): CommitRecord {
  const hash = String(n).padStart(8, '0');
  return {
    projectKey: 'SHOP', repo: { workspace: 'ws', slug: 'api' }, hash, shortHash: hash.slice(0, 7), message: `commit ${n}`, authorName: 'Ada',
    date: `2026-12-${String(1 + (n % 28)).padStart(2, '0')}T00:00:${String(n % 60).padStart(2, '0')}Z`, url: 'u', files: [], status: 'nokey',
    validKeys: [], badKeys: [], resolution: 'open', scannedAt: 't', ...over,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadSiblings).mockResolvedValue(new Map());
  vi.mocked(suggestForCommit).mockResolvedValue({ items: [], source: 'heuristic', createdAt: 't' });
});

describe('pickForAutoSuggest', () => {
  it('keeps only open untracked records without suggestions, newest first, capped', () => {
    const records = [
      ...Array.from({ length: AUTO_SUGGEST_CAP + 10 }, (_, i) => rec(i + 1)),
      rec(100, { status: 'linked' }),
      rec(101, { resolution: 'ignored' }),
      rec(102, { suggestions: { items: [], source: 'llm', createdAt: 't' } }),
    ];
    const picked = pickForAutoSuggest(records);
    expect(picked).toHaveLength(AUTO_SUGGEST_CAP);
    expect(picked.map((r) => r.hash)).not.toContain('00000100');
    expect(picked.map((r) => r.hash)).not.toContain('00000101');
    expect(picked.map((r) => r.hash)).not.toContain('00000102');
    const dates = picked.map((r) => r.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });
});

describe('autoSuggestNewest', () => {
  it('suggests for each picked record, sharing one sibling sweep', async () => {
    const siblings = new Map([['SHOP-1', { files: new Set(['a.ts']), messages: ['m'] }]]);
    vi.mocked(loadSiblings).mockResolvedValue(siblings);
    const counts = await autoSuggestNewest([rec(1), rec(2), rec(3)]);
    expect(counts).toEqual({ attempted: 3, succeeded: 3, failed: 0 });
    expect(loadSiblings).toHaveBeenCalledTimes(1);
    expect(suggestForCommit).toHaveBeenCalledTimes(3);
    expect(vi.mocked(suggestForCommit).mock.calls[0][1]).toEqual({ siblings });
  });

  it('does nothing when there is nothing to suggest', async () => {
    expect(await autoSuggestNewest([rec(1, { status: 'linked' })])).toEqual({ attempted: 0, succeeded: 0, failed: 0 });
    expect(loadSiblings).not.toHaveBeenCalled();
  });

  it('swallows individual failures and keeps going', async () => {
    vi.mocked(suggestForCommit)
      .mockRejectedValueOnce(new Error('llm down'))
      .mockResolvedValue({ items: [], source: 'heuristic', createdAt: 't' });
    const counts = await autoSuggestNewest([rec(1), rec(2), rec(3), rec(4)]);
    expect(counts).toEqual({ attempted: 4, succeeded: 3, failed: 1 });
  });

  it('still suggests when the sibling sweep fails', async () => {
    vi.mocked(loadSiblings).mockRejectedValue(new Error('kvs down'));
    const counts = await autoSuggestNewest([rec(1)]);
    expect(counts.succeeded).toBe(1);
    expect(vi.mocked(suggestForCommit).mock.calls[0][1]).toEqual({ siblings: undefined });
  });

  it('never runs more than the concurrency limit at once', async () => {
    let active = 0;
    let peak = 0;
    vi.mocked(suggestForCommit).mockImplementation(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return { items: [], source: 'heuristic', createdAt: 't' };
    });
    await autoSuggestNewest(Array.from({ length: 10 }, (_, i) => rec(i + 1)));
    expect(peak).toBe(AUTO_SUGGEST_CONCURRENCY);
  });
});

describe('autoSuggestBacklog', () => {
  it('also pre-matches older stored commits that never got suggestions', async () => {
    vi.mocked(listByProject).mockResolvedValue({ records: [rec(1), rec(2)] });
    const counts = await autoSuggestBacklog('SHOP', [rec(3), rec(2)]);
    expect(counts.attempted).toBe(3);
    expect(vi.mocked(suggestForCommit).mock.calls.map(([r]) => r.hash).sort()).toEqual(['00000001', '00000002', '00000003']);
  });

  it('still handles the fresh commits when the stored backlog cannot be read', async () => {
    vi.mocked(listByProject).mockRejectedValue(new Error('kvs down'));
    expect((await autoSuggestBacklog('SHOP', [rec(4)])).attempted).toBe(1);
  });
});
