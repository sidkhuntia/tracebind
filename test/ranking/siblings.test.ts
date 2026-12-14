import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/kvs', async () => (await import('../storage/fake-kvs')).kvsModule);
vi.mock('../../src/clients/jira', () => ({ searchOpenIssues: vi.fn() }));
vi.mock('../../src/clients/bitbucket', () => ({ getDiff: vi.fn() }));
vi.mock('../../src/ranking/llm-client', () => ({ rankWithLlm: vi.fn() }));

import { searchOpenIssues } from '../../src/clients/jira';
import { getDiff } from '../../src/clients/bitbucket';
import { heuristicSuggestions, scoreCandidates, type SiblingMap } from '../../src/ranking/heuristic';
import { buildPrompt } from '../../src/ranking/llm';
import { rankWithLlm } from '../../src/ranking/llm-client';
import { loadSiblings, suggestForCommit } from '../../src/ranking/suggest';
import type { CommitRecord } from '../../src/shared/types';
import { saveCommit } from '../../src/storage/commits';
import { store } from '../storage/fake-kvs';

const NOW = new Date();
const iso = NOW.toISOString();
const issue = (key: string, summary: string) => ({ key, summary, labels: [], components: [], issueType: 'Task', updated: iso });
// None of these summaries share a word with the commit below.
const ISSUES = [issue('SHOP-3', 'Overhaul onboarding wizard'), issue('SHOP-4', 'Invoice export formats')];

function rec(hash: string, over: Partial<CommitRecord> = {}): CommitRecord {
  return {
    projectKey: 'SHOP', repo: { workspace: 'ws', slug: 'api' }, hash, shortHash: hash.slice(0, 7), message: 'tweak', authorName: 'Ada',
    date: iso, url: 'u', files: [], status: 'nokey', validKeys: [], badKeys: [], resolution: 'open', scannedAt: iso, ...over,
  };
}

const sib = (files: string[], messages: string[] = []): SiblingMap => new Map([['SHOP-3', { files: new Set(files), messages }]]);

beforeEach(() => {
  store.clear();
  vi.mocked(searchOpenIssues).mockReset().mockResolvedValue(ISSUES);
  vi.mocked(getDiff).mockReset().mockResolvedValue('');
  vi.mocked(rankWithLlm).mockReset().mockRejectedValue(new Error('llm off'));
});

describe('scoreCandidates with siblings', () => {
  const commit = (files: string[]) => ({ message: 'zzz', files });

  it('scores exact paths 3 each and same-directory paths 1 each', () => {
    const [top] = scoreCandidates(commit(['src/auth/session.ts', 'src/auth/other.ts']), ISSUES, NOW, sib(['src/auth/session.ts']));
    expect(top.candidate.key).toBe('SHOP-3');
    expect(top.siblingScore).toBe(4);
    expect(top.siblingFiles).toEqual(['src/auth/session.ts']);
  });

  it('caps the sibling contribution at 9', () => {
    const files = Array.from({ length: 10 }, (_, i) => `src/a/f${i}.ts`);
    const [top] = scoreCandidates(commit(files), ISSUES, NOW, sib(files));
    expect(top.siblingScore).toBe(9);
  });

  it('ignores root-level files for the directory rule', () => {
    const [top] = scoreCandidates(commit(['b.ts']), ISSUES, NOW, sib(['a.ts']));
    expect(top.siblingScore).toBeUndefined();
  });

  it('is unchanged without siblings', () => {
    const [top] = scoreCandidates(commit(['src/auth/session.ts']), ISSUES, NOW);
    expect(top.siblingScore).toBeUndefined();
  });

  it('explains the match in the suggestion reason', () => {
    const scored = scoreCandidates(commit(['src/auth/session.ts']), ISSUES, NOW, sib(['src/auth/session.ts']));
    expect(heuristicSuggestions(scored)[0]).toMatchObject({ issueKey: 'SHOP-3', reason: "Touches the same files as SHOP-3's commits" });
    const dirOnly = scoreCandidates(commit(['src/auth/new.ts']), ISSUES, NOW, sib(['src/auth/session.ts']));
    expect(heuristicSuggestions(dirOnly)[0].reason).toBe("Touches the same folders as SHOP-3's commits");
  });
});

describe('buildPrompt with siblings', () => {
  const commit = { shortHash: 'abc1234', message: 'm', files: [], repo: 'ws/api' };
  const siblings: SiblingMap = new Map([
    ['SHOP-3', { files: new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g']), messages: ['one', 'two', 'three'] }],
  ]);

  it('lists up to 2 messages and 5 paths per candidate', () => {
    const { user } = buildPrompt(commit, [issueCandidate('SHOP-3'), issueCandidate('SHOP-4')], siblings);
    expect(user).toContain('linked commits: one ; two');
    expect(user).not.toContain('three');
    expect(user).toContain('linked commits touched: a, b, c, d, e');
    expect(user).not.toContain('f, g');
    expect(user.match(/linked commits/g)).toHaveLength(2);
  });

  it('is unchanged without siblings', () => {
    expect(buildPrompt(commit, [issueCandidate('SHOP-3')]).user).not.toContain('linked commits');
  });
});

function issueCandidate(key: string) {
  return { key, summary: 's', labels: [], components: [], issueType: 'Task', updated: iso };
}

describe('loadSiblings', () => {
  it('collects files and first lines per issue from linked and resolved commits', async () => {
    await saveCommit(rec('1111111a', { status: 'linked', validKeys: ['SHOP-3'], message: 'SHOP-3 add session\n\nbody', files: ['src/auth/session.ts'] }));
    await saveCommit(rec('2222222b', { resolution: 'linked', resolvedIssueKey: 'SHOP-4', files: ['src/inv/x.ts'] }));
    await saveCommit(rec('3333333c', { files: ['src/ignored.ts'] }));
    await saveCommit(rec('4444444d', { projectKey: 'OPS', status: 'linked', validKeys: ['SHOP-3'], files: ['other.ts'] }));
    const map = await loadSiblings('SHOP');
    expect([...map.keys()].sort()).toEqual(['SHOP-3', 'SHOP-4']);
    expect([...(map.get('SHOP-3')?.files ?? [])]).toEqual(['src/auth/session.ts']);
    expect(map.get('SHOP-3')?.messages).toEqual(['SHOP-3 add session']);
  });

  it('reads at most 400 records', async () => {
    for (let i = 0; i < 450; i += 1) {
      await saveCommit(rec(`h${String(i).padStart(6, '0')}`, { status: 'linked', validKeys: [`SHOP-${i}`], files: [`f${i}.ts`] }));
    }
    expect((await loadSiblings('SHOP')).size).toBe(400);
  });
});

describe('suggestForCommit with sibling evidence', () => {
  it('ranks SHOP-3 first when its linked commits touched the same file, with no word overlap', async () => {
    await saveCommit(rec('5555555e', { status: 'linked', validKeys: ['SHOP-3'], files: ['src/auth/session.ts'] }));
    const target = rec('6666666f', { message: 'qqq', files: ['src/auth/session.ts'] });
    await saveCommit(target);
    const set = await suggestForCommit(target);
    expect(set.source).toBe('heuristic');
    expect(set.items[0]).toMatchObject({ issueKey: 'SHOP-3', reason: "Touches the same files as SHOP-3's commits" });
  });

  it('sweeps storage once per suggestion, or not at all when siblings are supplied', async () => {
    const { kvs } = await import('@forge/kvs');
    const target = rec('7777777a', { message: 'qqq', files: ['x.ts'] });
    await saveCommit(target);
    vi.mocked(kvs.query).mockClear();
    await suggestForCommit(target, { refresh: true });
    expect(vi.mocked(kvs.query)).toHaveBeenCalledTimes(1);
    vi.mocked(kvs.query).mockClear();
    await suggestForCommit(target, { refresh: true, siblings: new Map() });
    expect(vi.mocked(kvs.query)).not.toHaveBeenCalled();
  });

  it('passes sibling evidence into the LLM prompt', async () => {
    await saveCommit(rec('8888888b', { status: 'linked', validKeys: ['SHOP-3'], message: 'SHOP-3 session guard', files: ['src/auth/session.ts'] }));
    vi.mocked(rankWithLlm).mockResolvedValue({ text: JSON.stringify({ suggestions: [{ issueKey: 'SHOP-3', confidence: 80, reason: 'same files' }] }) });
    const target = rec('9999999c', { message: 'qqq', files: ['src/auth/session.ts'] });
    await saveCommit(target);
    await suggestForCommit(target);
    expect(vi.mocked(rankWithLlm).mock.calls[0][0].user).toContain('linked commits touched: src/auth/session.ts');
  });
});
