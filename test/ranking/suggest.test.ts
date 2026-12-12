import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/clients/jira', () => ({ searchOpenIssues: vi.fn() }));
vi.mock('../../src/clients/bitbucket', () => ({ getDiff: vi.fn() }));
vi.mock('../../src/storage/commits', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/storage/commits')>()),
  saveSuggestions: vi.fn(),
}));
vi.mock('../../src/ranking/llm-client', () => ({ rankWithLlm: vi.fn() }));

import { getDiff } from '../../src/clients/bitbucket';
import { searchOpenIssues } from '../../src/clients/jira';
import { rankWithLlm } from '../../src/ranking/llm-client';
import { suggestForCommit } from '../../src/ranking/suggest';
import type { CommitRecord, SuggestionSet } from '../../src/shared/types';
import { saveSuggestions } from '../../src/storage/commits';

const NOW = new Date().toISOString();
const ISSUES = [
  { key: 'SHOP-1', summary: 'Login redirect loops when session expires', labels: ['auth'], components: ['auth'], issueType: 'Bug', updated: NOW },
  { key: 'SHOP-2', summary: 'Add rate limiting to checkout', labels: ['checkout'], components: ['checkout'], issueType: 'Task', updated: NOW },
];

const record: CommitRecord = {
  projectKey: 'SHOP',
  repo: { workspace: 'ws', slug: 'api' },
  hash: 'abcdef1234567890',
  shortHash: 'abcdef1',
  message: 'handle expired session in auth middleware',
  authorName: 'Ana',
  date: NOW,
  url: 'https://bitbucket.org/ws/api/commits/abcdef1234567890',
  files: ['src/auth/session.ts'],
  status: 'nokey',
  validKeys: [],
  badKeys: [],
  resolution: 'open',
  scannedAt: NOW,
};

const cached: SuggestionSet = {
  items: [{ issueKey: 'SHOP-9', summary: 'Cached', confidence: 50, reason: 'cached' }],
  source: 'llm',
  createdAt: NOW,
};

const llmReply = (text: string) => ({ text, inputTokens: 100, outputTokens: 20 });
const goodJson = JSON.stringify({ suggestions: [{ issueKey: 'SHOP-1', confidence: 91, reason: 'Session expiry handling' }] });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(searchOpenIssues).mockResolvedValue(ISSUES);
  vi.mocked(getDiff).mockResolvedValue('diff --git a b');
  vi.mocked(saveSuggestions).mockResolvedValue(undefined);
});

describe('suggestForCommit', () => {
  it('returns cached suggestions without any calls', async () => {
    const result = await suggestForCommit({ ...record, suggestions: cached });
    expect(result).toBe(cached);
    expect(searchOpenIssues).not.toHaveBeenCalled();
    expect(rankWithLlm).not.toHaveBeenCalled();
    expect(saveSuggestions).not.toHaveBeenCalled();
  });

  it('recomputes when refresh is true', async () => {
    vi.mocked(rankWithLlm).mockResolvedValue(llmReply(goodJson));
    const result = await suggestForCommit({ ...record, suggestions: cached }, { refresh: true });
    expect(result.items[0]?.issueKey).toBe('SHOP-1');
    expect(searchOpenIssues).toHaveBeenCalledWith('SHOP');
  });

  it('uses the LLM answer and saves it under the commit id', async () => {
    vi.mocked(rankWithLlm).mockResolvedValue(llmReply(goodJson));
    const result = await suggestForCommit(record);
    expect(result.source).toBe('llm');
    expect(result.items).toEqual([
      { issueKey: 'SHOP-1', summary: ISSUES[0]?.summary, confidence: 91, reason: 'Session expiry handling' },
    ]);
    expect(getDiff).toHaveBeenCalledWith(record.repo, record.hash, 4096);
    expect(saveSuggestions).toHaveBeenCalledWith('ws:api:abcdef1234567890', result);
    const prompt = vi.mocked(rankWithLlm).mock.calls[0]?.[0];
    expect(prompt?.user).toContain('diff --git a b');
    expect(prompt?.user).toContain('SHOP-1 | Login redirect');
  });

  it('still asks the LLM when the diff cannot be fetched', async () => {
    vi.mocked(getDiff).mockRejectedValue(new Error('boom'));
    vi.mocked(rankWithLlm).mockResolvedValue(llmReply(goodJson));
    const result = await suggestForCommit(record);
    expect(result.source).toBe('llm');
    expect(vi.mocked(rankWithLlm).mock.calls[0]?.[0].user).toContain('(none)');
  });

  it('falls back to the heuristic when the LLM throws', async () => {
    vi.mocked(rankWithLlm).mockRejectedValue(new Error('429'));
    const result = await suggestForCommit(record);
    expect(result.source).toBe('heuristic');
    expect(result.items[0]?.issueKey).toBe('SHOP-1');
    expect(result.items[0]?.reason).toMatch(/^Matches:/);
    expect(saveSuggestions).toHaveBeenCalledWith('ws:api:abcdef1234567890', result);
  });

  it('falls back to the heuristic when the answer is unparseable', async () => {
    vi.mocked(rankWithLlm).mockResolvedValue(llmReply('I think SHOP-1, not JSON'));
    const result = await suggestForCommit(record);
    expect(result.source).toBe('heuristic');
    expect(result.items[0]?.issueKey).toBe('SHOP-1');
  });

  it('falls back when the LLM only names keys outside the shortlist', async () => {
    const outside = JSON.stringify({ suggestions: [{ issueKey: 'SHOP-77', confidence: 90, reason: 'x' }] });
    vi.mocked(rankWithLlm).mockResolvedValue(llmReply(outside));
    expect((await suggestForCommit(record)).source).toBe('heuristic');
  });

  it('returns an empty heuristic set without calling the LLM when there are no candidates', async () => {
    vi.mocked(searchOpenIssues).mockResolvedValue([]);
    const result = await suggestForCommit(record);
    expect(result).toMatchObject({ items: [], source: 'heuristic' });
    expect(rankWithLlm).not.toHaveBeenCalled();
    expect(saveSuggestions).not.toHaveBeenCalled();
  });

  it('propagates a Jira search failure', async () => {
    vi.mocked(searchOpenIssues).mockRejectedValue(new Error('jira down'));
    await expect(suggestForCommit(record)).rejects.toThrow('jira down');
  });
});
