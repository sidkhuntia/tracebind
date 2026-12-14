import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/kvs', async () => (await import('../storage/fake-kvs')).kvsModule);
vi.mock('../../src/linking/remote-link', () => ({ linkCommitToIssue: vi.fn() }));

import { linkCommitToIssue } from '../../src/linking/remote-link';
import { bulkLink, listMatchCandidates } from '../../src/resolvers/bulk';
import { safe, type ResolverRequest } from '../../src/resolvers/context';
import { TracebindError } from '../../src/shared/errors';
import type { CommitRecord, Suggestion } from '../../src/shared/types';
import { saveCommit } from '../../src/storage/commits';
import { store } from '../storage/fake-kvs';

const repo = { workspace: 'ws', slug: 'api' };
const req = <P>(payload?: P, project: string | null = 'SHOP'): ResolverRequest<P> => ({
  payload,
  context: { accountId: 'user-1', extension: project ? { project: { key: project } } : {} },
});
const id = (hash: string) => `ws:api:${hash}`;
const sug = (issueKey: string, confidence: number): Suggestion => ({ issueKey, summary: `${issueKey} summary`, confidence, reason: 'because' });

function rec(hash: string, over: Partial<CommitRecord> = {}): CommitRecord {
  return {
    projectKey: 'SHOP', repo, hash, shortHash: hash.slice(0, 7), message: 'do thing\n\nbody', authorName: 'Ada', date: '2026-12-01T00:00:00Z',
    url: 'u', files: [], status: 'nokey', validKeys: [], badKeys: [], resolution: 'open', scannedAt: 't', ...over,
  };
}
const withSug = (items: Suggestion[], source: 'llm' | 'heuristic' = 'llm') => ({ suggestions: { items, source, createdAt: 't' } });

beforeEach(async () => {
  store.clear();
  vi.mocked(linkCommitToIssue).mockReset().mockImplementation(async (_r, key) => ({ issueKey: key.toUpperCase() }));
  await saveCommit(rec('aaaaaaa1'));
  await saveCommit(rec('bbbbbbb2'));
  await saveCommit(rec('ccccccc3'));
  await saveCommit(rec('ddddddd4', { projectKey: 'OPS' }));
  await saveCommit(rec('eeeeeee5', { resolution: 'ignored' }));
});

describe('bulkLink', () => {
  it('links each item in order with the caller account', async () => {
    const out = await bulkLink(req({ items: [{ id: id('aaaaaaa1'), issueKey: 'SHOP-1' }, { id: id('bbbbbbb2'), issueKey: 'shop-2' }] }));
    expect(out.results).toEqual([
      { id: id('aaaaaaa1'), ok: true, issueKey: 'SHOP-1' },
      { id: id('bbbbbbb2'), ok: true, issueKey: 'SHOP-2' },
    ]);
    const calls = vi.mocked(linkCommitToIssue).mock.calls;
    expect(calls.map((c) => [c[0].hash, c[1], c[2]])).toEqual([['aaaaaaa1', 'SHOP-1', 'user-1'], ['bbbbbbb2', 'shop-2', 'user-1']]);
  });

  it('keeps going after a failure and reports each reason', async () => {
    vi.mocked(linkCommitToIssue).mockImplementation(async (r, key) => {
      if (r.hash === 'aaaaaaa1') throw new TracebindError('issue_not_found', "SHOP-1 doesn't exist or you can't see it.");
      if (r.hash === 'bbbbbbb2') throw new Error('secret internals');
      return { issueKey: key };
    });
    const { results } = await bulkLink(req({
      items: [
        { id: id('aaaaaaa1'), issueKey: 'SHOP-1' },
        { id: id('bbbbbbb2'), issueKey: 'SHOP-2' },
        { id: id('ccccccc3'), issueKey: 'SHOP-3' },
        { id: id('ddddddd4'), issueKey: 'SHOP-4' },
        { id: id('eeeeeee5'), issueKey: 'SHOP-5' },
        { id: 'ws:api:0000000', issueKey: 'SHOP-6' },
      ],
    }));
    expect(results.map((r) => r.ok)).toEqual([false, false, true, false, false, false]);
    expect(results[0]).toEqual({ id: id('aaaaaaa1'), ok: false, error: "SHOP-1 doesn't exist or you can't see it." });
    expect(JSON.stringify(results[1])).not.toContain('secret internals');
    expect(linkCommitToIssue).toHaveBeenCalledTimes(3);
  });

  it.each([
    [undefined], [{}], [{ items: 'x' }], [{ items: [] }],
    [{ items: Array.from({ length: 26 }, () => ({ id: 'a', issueKey: 'SHOP-1' })) }],
    [{ items: [{ id: 'a' }] }], [{ items: [null] }], [{ items: [{ id: 'a', issueKey: '  ' }] }],
  ])('rejects invalid payload %j', async (payload) => {
    expect((await safe(bulkLink)(req(payload))).ok).toBe(false);
    expect(linkCommitToIssue).not.toHaveBeenCalled();
  });

  it('accepts exactly 25 items', async () => {
    const items = Array.from({ length: 25 }, () => ({ id: id('aaaaaaa1'), issueKey: 'SHOP-1' }));
    expect((await bulkLink(req({ items }))).results).toHaveLength(25);
  });

  it('needs a project and a signed-in user', async () => {
    const payload = { items: [{ id: id('aaaaaaa1'), issueKey: 'SHOP-1' }] };
    expect((await safe(bulkLink)(req(payload, null))).ok).toBe(false);
    expect((await safe(bulkLink)({ payload, context: { extension: { project: { key: 'SHOP' } } } })).ok).toBe(false);
  });
});

describe('listMatchCandidates', () => {
  beforeEach(async () => {
    await saveCommit(rec('a000001', { date: '2026-12-03T00:00:00Z', ...withSug([sug('SHOP-1', 95), sug('SHOP-2', 40)]) }));
    await saveCommit(rec('a000002', { date: '2026-12-05T00:00:00Z', message: 'newer', agent: 'Claude Code', ...withSug([sug('SHOP-2', 86)], 'heuristic') }));
    await saveCommit(rec('a000003', { ...withSug([sug('SHOP-3', 84)]) }));
    await saveCommit(rec('a000004', {}));
    await saveCommit(rec('a000005', { resolution: 'linked', ...withSug([sug('SHOP-9', 99)]) }));
    await saveCommit(rec('a000006', { status: 'linked', validKeys: ['SHOP-1'], ...withSug([sug('SHOP-9', 99)]) }));
    await saveCommit(rec('a000007', { projectKey: 'OPS', ...withSug([sug('OPS-1', 99)]) }));
    await saveCommit(rec('a000008', { date: '2026-12-04T00:00:00Z', message: 'x\n\nCo-Authored-By: Claude <noreply@anthropic.com>', ...withSug([sug('SHOP-4', 60)]) }));
  });

  it('defaults to 85, newest first, open untracked in this project only', async () => {
    const out = await listMatchCandidates(req({}));
    expect(out.map((c) => c.shortHash)).toEqual(['a000002', 'a000001']);
    expect(out[0]).toEqual({
      id: id('a000002'), shortHash: 'a000002', firstLine: 'newer', authorName: 'Ada', agent: 'Claude Code',
      issueKey: 'SHOP-2', summary: 'SHOP-2 summary', confidence: 86, reason: 'because', source: 'heuristic',
    });
    expect(out[1]).not.toHaveProperty('agent');
  });

  it('judges only the top suggestion, not lower ones', async () => {
    // a000001 also carries a 40% second suggestion; it must not appear as its own row.
    const out = await listMatchCandidates(req({ minConfidence: 50 }));
    expect(out.filter((c) => c.shortHash === 'a000001').map((c) => c.issueKey)).toEqual(['SHOP-1']);
    expect(await listMatchCandidates(req({ minConfidence: 100 }))).toEqual([]);
  });

  it('clamps minConfidence to 50-100 and falls back to 85 for junk', async () => {
    expect((await listMatchCandidates(req({ minConfidence: 0 }))).map((c) => c.shortHash)).toEqual(['a000002', 'a000008', 'a000001', 'a000003']);
    expect((await listMatchCandidates(req({ minConfidence: 55 }))).map((c) => c.shortHash)).toEqual(['a000002', 'a000008', 'a000001', 'a000003']);
    expect((await listMatchCandidates(req({ minConfidence: 500 }))).length).toBe(0);
    expect((await listMatchCandidates(req({ minConfidence: 'abc' }))).length).toBe(2);
    expect((await listMatchCandidates(req())).length).toBe(2);
  });

  it('returns at most 50', async () => {
    for (let i = 0; i < 60; i += 1) await saveCommit(rec(`b${String(i).padStart(6, '0')}`, withSug([sug('SHOP-1', 90)])));
    expect(await listMatchCandidates(req({ minConfidence: 90 }))).toHaveLength(50);
  });
});
