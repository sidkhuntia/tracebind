import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/kvs', async () => (await import('./fake-kvs')).kvsModule);

import { commitId, findByHashPrefix, getCommitById, listByProject, saveCommit, saveSuggestions, setResolution } from '../../src/storage/commits';
import type { CommitRecord } from '../../src/shared/types';
import { store } from './fake-kvs';

const repo = { workspace: 'ws', slug: 'shop-api' };

function record(hash: string, over: Partial<CommitRecord> = {}): CommitRecord {
  return {
    projectKey: 'SHOP', repo, hash, shortHash: hash.slice(0, 7), message: 'fix thing', authorName: 'Ada', date: '2026-12-01T00:00:00Z',
    url: 'https://bb/c', files: ['a.ts'], status: 'nokey', validKeys: [], badKeys: [], resolution: 'open', scannedAt: '2026-12-02T00:00:00Z', ...over,
  };
}

beforeEach(() => store.clear());

describe('commit ids and saveCommit', () => {
  it('builds ids and round-trips through the hash pointer', async () => {
    expect(commitId(repo, 'abc1234')).toBe('ws:shop-api:abc1234');
    await saveCommit(record('abc1234def'));
    expect(store.get('h:abc1234def')).toEqual({ projectKey: 'SHOP', workspace: 'ws', slug: 'shop-api' });
    expect((await getCommitById('ws:shop-api:abc1234def'))?.shortHash).toBe('abc1234');
    expect(await getCommitById('ws:other:abc1234def')).toBeUndefined();
    expect(await getCommitById('garbage')).toBeUndefined();
  });

  it('keeps resolution and suggestions when a rescan saves again', async () => {
    const suggestions = { items: [{ issueKey: 'SHOP-1', summary: 's', confidence: 80, reason: 'r' }], source: 'llm' as const, createdAt: 'now' };
    await saveCommit(record('abc1234def', { resolution: 'linked', resolvedIssueKey: 'SHOP-1', resolvedBy: 'acc', resolvedAt: 'then', suggestions }));
    await saveCommit(record('abc1234def', { message: 'new message', files: ['b.ts'], scannedAt: 'later' }));
    const saved = await getCommitById('ws:shop-api:abc1234def');
    expect(saved).toMatchObject({ message: 'new message', files: ['b.ts'], scannedAt: 'later', resolution: 'linked', resolvedIssueKey: 'SHOP-1', resolvedBy: 'acc', resolvedAt: 'then', suggestions });
  });
});

describe('findByHashPrefix', () => {
  beforeEach(async () => {
    await saveCommit(record('abcdef1aaa'));
    await saveCommit(record('abcdef1bbb', { projectKey: 'OPS', repo: { workspace: 'ws', slug: 'ops-api' } }));
    await saveCommit(record('1234567000'));
  });

  it('finds a unique prefix', async () => {
    const result = await findByHashPrefix('1234567');
    expect(result).toMatchObject({ kind: 'found', record: { hash: '1234567000' } });
  });

  it('returns none when nothing matches', async () => {
    expect(await findByHashPrefix('fffffff')).toEqual({ kind: 'none' });
  });

  it('returns ambiguous for several matches, and narrows by project', async () => {
    expect(await findByHashPrefix('abcdef1a')).toMatchObject({ kind: 'found' });
    expect(await findByHashPrefix('abcdef1')).toEqual({ kind: 'ambiguous', count: 2 });
    expect(await findByHashPrefix('abcdef1', 'OPS')).toMatchObject({ kind: 'found', record: { hash: 'abcdef1bbb' } });
  });

  it('rejects prefixes under 7 characters', async () => {
    await expect(findByHashPrefix('abc123')).rejects.toMatchObject({ code: 'invalid_hash' });
  });
});

describe('listByProject, setResolution, saveSuggestions', () => {
  it('filters, sorts newest first and pages with a cursor', async () => {
    for (let i = 0; i < 5; i += 1) await saveCommit(record(`aaaaaaa${i}`, { date: `2026-12-0${i + 1}T00:00:00Z`, status: i % 2 ? 'mistyped' : 'nokey' }));
    await saveCommit(record('bbbbbbb0', { projectKey: 'OPS' }));
    const all = await listByProject('SHOP', () => true, undefined, 2);
    expect(all.records).toHaveLength(2);
    expect(all.nextCursor).toBeDefined();
    const rest = await listByProject('SHOP', () => true, all.nextCursor, 100);
    expect(rest.records).toHaveLength(3);
    const onlyNokey = await listByProject('SHOP', (r) => r.status === 'nokey');
    expect(onlyNokey.records.map((r) => r.hash)).toEqual(['aaaaaaa4', 'aaaaaaa2', 'aaaaaaa0']);
  });

  it('records and clears a resolution', async () => {
    await saveCommit(record('abc1234def'));
    const id = 'ws:shop-api:abc1234def';
    const linked = await setResolution(id, 'linked', { issueKey: 'SHOP-3', accountId: 'acc' });
    expect(linked).toMatchObject({ resolution: 'linked', resolvedIssueKey: 'SHOP-3', resolvedBy: 'acc' });
    expect(linked.resolvedAt).toBeDefined();
    const reopened = await setResolution(id, 'open');
    expect(reopened.resolution).toBe('open');
    expect(reopened.resolvedIssueKey).toBeUndefined();
    expect((await getCommitById(id))?.resolvedBy).toBeUndefined();
  });

  it('saves suggestions and errors on unknown commits', async () => {
    await saveCommit(record('abc1234def'));
    await saveSuggestions('ws:shop-api:abc1234def', { items: [], source: 'heuristic', createdAt: 'now' });
    expect((await getCommitById('ws:shop-api:abc1234def'))?.suggestions?.source).toBe('heuristic');
    await expect(setResolution('ws:shop-api:missing1', 'ignored')).rejects.toMatchObject({ code: 'commit_not_found' });
  });
});

describe('waive reasons', () => {
  const base = (): CommitRecord => ({
    projectKey: 'SHOP', repo: { workspace: 'ws', slug: 'api' }, hash: 'abcdef1234', shortHash: 'abcdef1', message: 'm', authorName: 'a',
    date: '2026-12-01T00:00:00Z', url: 'u', files: [], status: 'nokey', validKeys: [], badKeys: [], resolution: 'open', scannedAt: 't',
  });
  const id = 'ws:api:abcdef1234';

  it('stores the reason only while ignored and clears it on restore or link', async () => {
    await saveCommit(base());
    expect(await setResolution(id, 'ignored', { accountId: 'u', waiveReason: 'docs', waiveNote: 'readme' })).toMatchObject({ waiveReason: 'docs', waiveNote: 'readme' });
    expect(await setResolution(id, 'open')).not.toHaveProperty('waiveReason');
    await setResolution(id, 'ignored', { waiveReason: 'test' });
    const linked = await setResolution(id, 'linked', { issueKey: 'SHOP-1', waiveReason: 'test' });
    expect(linked).not.toHaveProperty('waiveReason');
    expect(linked).not.toHaveProperty('waiveNote');
  });

  it('survives a rescan', async () => {
    await saveCommit(base());
    await setResolution(id, 'ignored', { waiveReason: 'revert', waiveNote: 'n' });
    await saveCommit(base());
    expect(await getCommitById(id)).toMatchObject({ resolution: 'ignored', waiveReason: 'revert', waiveNote: 'n' });
  });
});
