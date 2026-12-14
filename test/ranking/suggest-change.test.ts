import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/clients/jira', () => ({ searchOpenIssues: vi.fn(), bulkFetchIssues: vi.fn() }));
vi.mock('../../src/ranking/llm-client', () => ({ rankWithLlm: vi.fn() }));

import { bulkFetchIssues, searchOpenIssues } from '../../src/clients/jira';
import { rankWithLlm } from '../../src/ranking/llm-client';
import { parseFiles, suggestForChange, truncateDiff } from '../../src/ranking/suggest-change';

const issue = (key: string, summary: string) => ({ key, summary, labels: [], components: [], issueType: 'Task', updated: '2026-12-10T00:00:00.000Z' });
const base = { projectKey: 'SHOP', message: 'fix session timeout on login\n\nmore' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(bulkFetchIssues).mockResolvedValue({ found: new Map(), missing: [] });
  vi.mocked(searchOpenIssues).mockResolvedValue([issue('SHOP-1', 'Session timeout on login'), issue('SHOP-2', 'Checkout banner')]);
});

describe('helpers', () => {
  it('splits, dedupes and caps files', () => {
    expect(parseFiles('a.ts, b.ts\na.ts')).toEqual(['a.ts', 'b.ts']);
    expect(parseFiles(Array.from({ length: 80 }, (_, i) => `f${i}`).join(','))).toHaveLength(50);
  });
  it('truncates diffs to 4096 bytes', () => {
    expect(new TextEncoder().encode(truncateDiff('é'.repeat(5000)) ?? '').length).toBeLessThanOrEqual(4096);
    expect(truncateDiff(undefined)).toBeUndefined();
  });
});

describe('suggestForChange', () => {
  it('returns the already-tracked key when it exists in Jira', async () => {
    vi.mocked(bulkFetchIssues).mockResolvedValue({ found: new Map([['SHOP-9', { key: 'SHOP-9', summary: 'Nine', status: 'Open' }]]), missing: [] });
    const result = await suggestForChange({ ...base, branch: 'feature/SHOP-9-session' });
    expect(result.alreadyTracked).toEqual({ issueKey: 'SHOP-9', summary: 'Nine' });
    expect(result.recommended).toBeNull();
    expect(searchOpenIssues).not.toHaveBeenCalled();
  });

  it('ignores keys of other projects and keys missing in Jira', async () => {
    const result = await suggestForChange({ ...base, message: 'OPS-4 and SHOP-99 session timeout' });
    expect(bulkFetchIssues).toHaveBeenCalledWith(['SHOP-99']);
    expect(result.alreadyTracked).toBeUndefined();
  });

  it('uses the LLM and recommends a confident top match', async () => {
    vi.mocked(rankWithLlm).mockResolvedValue({ text: '{"suggestions":[{"issueKey":"SHOP-1","confidence":90,"reason":"same bug"}]}' });
    const result = await suggestForChange(base);
    expect(result.source).toBe('llm');
    expect(result.suggestions[0]).toMatchObject({ issueKey: 'SHOP-1', confidence: '90%' });
    expect(result.recommended).toEqual({ issueKey: 'SHOP-1', commitMessage: 'SHOP-1 fix session timeout on login' });
  });

  it('does not recommend below 70 percent', async () => {
    vi.mocked(rankWithLlm).mockResolvedValue({ text: '{"suggestions":[{"issueKey":"SHOP-1","confidence":69,"reason":"maybe"}]}' });
    const result = await suggestForChange(base);
    expect(result.recommended).toBeNull();
    expect(result.suggestions).toHaveLength(1);
  });

  it('falls back to the heuristic when the LLM fails', async () => {
    vi.mocked(rankWithLlm).mockRejectedValue(new Error('boom'));
    const result = await suggestForChange(base);
    expect(result.source).toBe('heuristic');
    expect(result.suggestions[0]?.issueKey).toBe('SHOP-1');
  });

  it('returns no suggestions when the project has no open issues', async () => {
    vi.mocked(searchOpenIssues).mockResolvedValue([]);
    const result = await suggestForChange(base);
    expect(result.suggestions).toEqual([]);
    expect(rankWithLlm).not.toHaveBeenCalled();
  });
});
