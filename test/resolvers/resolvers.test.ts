import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/kvs', async () => (await import('../storage/fake-kvs')).kvsModule);
vi.mock('@forge/api', () => ({ webTrigger: { getUrl: vi.fn(async () => 'https://example.test/webtrigger') } }));
vi.mock('@forge/events', () => ({ Queue: class { push = vi.fn(); } }));
vi.mock('../../src/clients/jira', () => ({ hasProjectAdmin: vi.fn() }));
vi.mock('../../src/clients/bitbucket', () => ({ getMainBranch: vi.fn() }));
vi.mock('../../src/clients/confluence', () => ({ findSpaceId: vi.fn() }));
vi.mock('../../src/scanner/backfill', () => ({ backfillRepos: vi.fn() }));

import { webTrigger } from '@forge/api';
import { getMainBranch } from '../../src/clients/bitbucket';
import { findSpaceId } from '../../src/clients/confluence';
import { hasProjectAdmin } from '../../src/clients/jira';
import { ADMIN_ONLY_MESSAGE, safe, type ResolverRequest } from '../../src/resolvers/context';
import { ignoreCommit, listCommits, restoreCommit } from '../../src/resolvers/commits';
import { getOverview } from '../../src/resolvers/overview';
import { connectRepo, disconnectRepo, getWebhookUrl, saveReportSettings, scanNow } from '../../src/resolvers/settings';
import { backfillRepos } from '../../src/scanner/backfill';
import { TracebindError } from '../../src/shared/errors';
import type { CommitRecord } from '../../src/shared/types';
import { getCommitById, saveCommit } from '../../src/storage/commits';
import { getReportSettings, listConnectedRepos, setScanState } from '../../src/storage/settings';
import { store } from '../storage/fake-kvs';

const repo = { workspace: 'ws', slug: 'shop-api' };

function req<P>(payload?: P, project: string | null = 'SHOP'): ResolverRequest<P> {
  return { payload, context: { accountId: 'user-1', extension: project ? { project: { key: project } } : {} } };
}

function record(hash: string, over: Partial<CommitRecord> = {}): CommitRecord {
  return {
    projectKey: 'SHOP', repo, hash, shortHash: hash.slice(0, 7), message: 'fix thing\n\nlong body', authorName: 'Ada',
    date: '2026-12-01T00:00:00Z', url: `https://bb/${hash}`, files: [], status: 'nokey', validKeys: [], badKeys: [],
    resolution: 'open', scannedAt: '2026-12-02T00:00:00Z', ...over,
  };
}

const id = (hash: string) => `ws:shop-api:${hash}`;

async function seed(): Promise<void> {
  await saveCommit(record('aaaaaaa1', { date: '2026-12-05T00:00:00Z' }));
  await saveCommit(record('bbbbbbb2', { status: 'mistyped', badKeys: ['shop-3'], keyHint: 'SHOP-3', date: '2026-12-04T00:00:00Z' }));
  await saveCommit(record('ccccccc3', { status: 'linked', validKeys: ['SHOP-1'] }));
  await saveCommit(record('ddddddd4', { resolution: 'ignored' }));
  await saveCommit(record('eeeeeee5', { resolution: 'linked', resolvedIssueKey: 'SHOP-2' }));
  await saveCommit(record('fffffff6', { resolution: 'created', resolvedIssueKey: 'SHOP-9' }));
  await saveCommit(record('9999999a', { projectKey: 'OPS' }));
}

beforeEach(async () => {
  store.clear();
  vi.mocked(hasProjectAdmin).mockReset().mockResolvedValue(true);
  vi.mocked(getMainBranch).mockReset().mockResolvedValue('main');
  vi.mocked(findSpaceId).mockReset().mockResolvedValue('space-1');
  vi.mocked(backfillRepos).mockReset().mockResolvedValue(1);
  await seed();
});

describe('listCommits', () => {
  const hashes = async (tab: string) => {
    const page = await listCommits(req({ tab }));
    return page.rows.map((r) => r.shortHash);
  };

  it('untracked is open and not already linked, newest first', async () => {
    expect(await hashes('untracked')).toEqual(['aaaaaaa', 'bbbbbbb']);
  });

  it('ignored and resolved split by resolution', async () => {
    expect(await hashes('ignored')).toEqual(['ddddddd']);
    expect((await hashes('resolved')).sort()).toEqual(['eeeeeee', 'fffffff']);
  });

  it('never returns another project and rejects unknown tabs', async () => {
    expect((await hashes('untracked')).includes('9999999')).toBe(false);
    await expect(listCommits(req({ tab: 'constructor' }))).rejects.toThrow(TracebindError);
    await expect(listCommits(req({ tab: 'bogus' }))).rejects.toThrow(TracebindError);
  });

  it('maps a record to a row with first line and top suggestion', async () => {
    const suggestion = { issueKey: 'SHOP-4', summary: 's', confidence: 82, reason: 'r' };
    await saveCommit(record('1111111b', { suggestions: { items: [suggestion], source: 'heuristic', createdAt: 't' }, date: '2026-12-09T00:00:00Z' }));
    const { rows } = await listCommits(req({ tab: 'untracked' }));
    expect(rows[0]).toEqual({
      id: id('1111111b'), shortHash: '1111111', url: 'https://bb/1111111b', firstLine: 'fix thing', authorName: 'Ada',
      date: '2026-12-09T00:00:00Z', status: 'nokey', badKeys: [], resolution: 'open', repo: 'ws/shop-api', topSuggestion: suggestion, suggestionSource: 'heuristic',
      suggestionCount: 1, flagReason: 'No Jira key in the commit message',
    });
    const mistyped = (await listCommits(req({ tab: 'untracked' }))).rows.find((r) => r.shortHash === 'bbbbbbb');
    expect(mistyped).toMatchObject({ badKeys: ['shop-3'], keyHint: 'SHOP-3' });
  });

  it('labels AI-authored rows, computing the agent for older records', async () => {
    await saveCommit(record('c1c1c1c1', { message: 'x\n\nCo-Authored-By: Claude <noreply@anthropic.com>' }));
    await saveCommit(record('c2c2c2c2', { agent: 'Cursor' }));
    const { rows } = await listCommits(req({ tab: 'untracked' }));
    expect(rows.find((r) => r.shortHash === 'c1c1c1c')?.agent).toBe('Claude Code');
    expect(rows.find((r) => r.shortHash === 'c2c2c2c')?.agent).toBe('Cursor');
    expect(rows.find((r) => r.shortHash === 'aaaaaaa')).not.toHaveProperty('agent');
  });

  it('includes the resolved issue key on resolved rows', async () => {
    const { rows } = await listCommits(req({ tab: 'resolved' }));
    expect(rows.map((r) => r.resolvedIssueKey).sort()).toEqual(['SHOP-2', 'SHOP-9']);
  });
});

describe('ignore and restore', () => {
  it('ignores then restores a commit in this project', async () => {
    await ignoreCommit(req({ id: id('aaaaaaa1') }));
    expect((await getCommitById(id('aaaaaaa1')))?.resolution).toBe('ignored');
    expect((await getCommitById(id('aaaaaaa1')))?.resolvedBy).toBe('user-1');
    await restoreCommit(req({ id: id('aaaaaaa1') }));
    expect((await getCommitById(id('aaaaaaa1')))?.resolution).toBe('open');
  });

  it('stores a trimmed waive reason and note, and restore clears them', async () => {
    await ignoreCommit(req({ id: id('aaaaaaa1'), reason: 'docs', note: '  README tweak  ' }));
    const stored = await getCommitById(id('aaaaaaa1'));
    expect(stored).toMatchObject({ resolution: 'ignored', waiveReason: 'docs', waiveNote: 'README tweak' });
    const { rows } = await listCommits(req({ tab: 'ignored' }));
    expect(rows.find((r) => r.shortHash === 'aaaaaaa')).toMatchObject({ waiveReason: 'docs', waiveNote: 'README tweak', resolvedBy: 'user-1', resolvedAt: expect.any(String) });
    await restoreCommit(req({ id: id('aaaaaaa1') }));
    const restored = await getCommitById(id('aaaaaaa1'));
    expect(restored).not.toHaveProperty('waiveReason');
    expect(restored).not.toHaveProperty('waiveNote');
  });

  it('defaults the reason to other and accepts no note', async () => {
    await ignoreCommit(req({ id: id('aaaaaaa1') }));
    const stored = await getCommitById(id('aaaaaaa1'));
    expect(stored?.waiveReason).toBe('other');
    expect(stored).not.toHaveProperty('waiveNote');
  });

  it.each([
    [{ reason: 'bogus' }],
    [{ reason: 42 }],
    [{ reason: 'docs', note: 'x'.repeat(201) }],
    [{ reason: 'docs', note: 12 }],
  ])('rejects an invalid waive payload %j and leaves the commit open', async (extra) => {
    const result = await safe(ignoreCommit)(req({ id: id('aaaaaaa1'), ...extra }));
    expect(result.ok).toBe(false);
    expect((await getCommitById(id('aaaaaaa1')))?.resolution).toBe('open');
  });

  it('keeps the waive reason when a rescan refreshes the record', async () => {
    await ignoreCommit(req({ id: id('aaaaaaa1'), reason: 'revert', note: 'oops' }));
    await saveCommit(record('aaaaaaa1', { date: '2026-12-05T00:00:00Z' }));
    expect(await getCommitById(id('aaaaaaa1'))).toMatchObject({ resolution: 'ignored', waiveReason: 'revert', waiveNote: 'oops' });
  });

  it('refuses a commit from another project', async () => {
    const result = await safe(ignoreCommit)(req({ id: id('9999999a') }));
    expect(result.ok).toBe(false);
    expect((await getCommitById(id('9999999a')))?.resolution).toBe('open');
  });

  it('refuses to ignore a resolved commit or restore an open one', async () => {
    expect((await safe(ignoreCommit)(req({ id: id('eeeeeee5') }))).ok).toBe(false);
    expect((await safe(restoreCommit)(req({ id: id('aaaaaaa1') }))).ok).toBe(false);
  });

  it('does not need admin rights', async () => {
    vi.mocked(hasProjectAdmin).mockResolvedValue(false);
    expect((await safe(ignoreCommit)(req({ id: id('aaaaaaa1') }))).ok).toBe(true);
  });
});

describe('admin gate', () => {
  it('blocks every settings resolver for non-admins with the standard message', async () => {
    vi.mocked(hasProjectAdmin).mockResolvedValue(false);
    const calls = [
      safe(connectRepo)(req(repo)), safe(disconnectRepo)(req(repo)), safe(scanNow)(req({})),
      safe(getWebhookUrl)(req({})), safe(saveReportSettings)(req({ spaceKey: 'ENG' })),
    ];
    for (const result of await Promise.all(calls)) expect(result).toEqual({ ok: false, error: ADMIN_ONLY_MESSAGE });
    expect(await listConnectedRepos('SHOP')).toEqual([]);
    expect(getMainBranch).not.toHaveBeenCalled();
  });

  it('reports isAdmin in the overview without failing for non-admins', async () => {
    vi.mocked(hasProjectAdmin).mockResolvedValue(false);
    expect((await getOverview(req())).isAdmin).toBe(false);
  });
});

describe('connectRepo', () => {
  it('rejects slugs with unsafe characters before any network call', async () => {
    for (const bad of [{ workspace: 'ws', slug: 'a/b' }, { workspace: 'w s', slug: 'x' }, { workspace: 'ws' }, undefined]) {
      expect((await safe(connectRepo)(req(bad))).ok).toBe(false);
    }
    expect(getMainBranch).not.toHaveBeenCalled();
  });

  it('connects a reachable repo and queues its first scan', async () => {
    expect(await safe(connectRepo)(req(repo))).toEqual({ ok: true, data: { queued: 1 } });
    expect((await listConnectedRepos('SHOP')).map((c) => c.repo)).toEqual([repo]);
    expect(backfillRepos).toHaveBeenCalledWith([repo]);
  });

  it('keeps the connection when the first scan cannot be queued', async () => {
    vi.mocked(backfillRepos).mockRejectedValue(new Error('queue down'));
    expect(await safe(connectRepo)(req(repo))).toEqual({ ok: true, data: { queued: 0 } });
    expect(await listConnectedRepos('SHOP')).toHaveLength(1);
  });

  it('explains when Bitbucket cannot read the repo and stores nothing', async () => {
    vi.mocked(getMainBranch).mockRejectedValue(new TracebindError('http_404', 'Bitbucket (404) could not find that resource.'));
    const result = await safe(connectRepo)(req(repo));
    expect(result).toEqual({ ok: false, error: expect.stringContaining('could not read ws/shop-api') });
    expect(result.ok === false && result.error).toContain('404');
    expect(await listConnectedRepos()).toEqual([]);
  });

  it('allows an empty repo that has no main branch yet', async () => {
    vi.mocked(getMainBranch).mockRejectedValue(new TracebindError('bitbucket_no_mainbranch', 'no main branch'));
    expect((await safe(connectRepo)(req(repo))).ok).toBe(true);
  });

  it('reports a conflict when another project already owns the repo', async () => {
    await connectRepo(req(repo, 'OPS'));
    expect(await safe(connectRepo)(req(repo))).toEqual({ ok: false, error: 'ws/shop-api is already connected to OPS.' });
  });
});

describe('disconnect, scan, webhook and report settings', () => {
  it('disconnects only repos owned by this project', async () => {
    await connectRepo(req(repo, 'OPS'));
    expect((await safe(disconnectRepo)(req(repo))).ok).toBe(false);
    expect(await listConnectedRepos('OPS')).toHaveLength(1);
    await disconnectRepo(req(repo, 'OPS'));
    expect(await listConnectedRepos()).toEqual([]);
  });

  it('scanNow queues this project\'s repos and errors when none are connected', async () => {
    expect((await safe(scanNow)(req({}))).ok).toBe(false);
    await connectRepo(req(repo));
    expect(await safe(scanNow)(req({}))).toEqual({ ok: true, data: { queued: 1 } });
    expect(backfillRepos).toHaveBeenCalledWith([repo]);
  });

  it('returns the web trigger URL for the bitbucket-push module', async () => {
    expect(await safe(getWebhookUrl)(req({}))).toEqual({ ok: true, data: { url: 'https://example.test/webtrigger' } });
    expect(webTrigger.getUrl).toHaveBeenCalledWith('bitbucket-push');
  });

  it('saves report settings after resolving the space id, and validates input', async () => {
    expect((await safe(saveReportSettings)(req({ spaceKey: 'bad key!' }))).ok).toBe(false);
    expect((await safe(saveReportSettings)(req({ spaceKey: 'ENG', parentPageId: 'abc' }))).ok).toBe(false);
    expect((await safe(saveReportSettings)(req({ spaceKey: 'ENG', parentPageId: '123' }))).ok).toBe(true);
    expect(await getReportSettings('SHOP')).toEqual({ spaceKey: 'ENG', spaceId: 'space-1', parentPageId: '123' });
  });
});

describe('getOverview', () => {
  it('returns repos with scan state, open counts by status and the report space', async () => {
    await connectRepo(req(repo));
    await setScanState(repo, { lastScanAt: '2026-12-06T00:00:00Z', lastError: 'Bitbucket (401) rejected the token.' });
    await saveReportSettings(req({ spaceKey: 'ENG' }));
    const overview = await getOverview(req());
    expect(overview).toMatchObject({
      projectKey: 'SHOP', isAdmin: true, lastScanAt: '2026-12-06T00:00:00Z', reportSpaceKey: 'ENG',
      counts: { untracked: 2, nokey: 1, mistyped: 1, aiAuthored: 0, readyToLink: 0 },
      countsCapped: false,
      accuracy: { decided: 0, topMatch: 0 },
      repos: [{ ...repo, lastScanAt: '2026-12-06T00:00:00Z', lastError: 'Bitbucket (401) rejected the token.', scan: { running: false, processed: 0 } }],
    });
  });

  it('counts AI-authored and ready-to-link commits and top-suggestion accuracy', async () => {
    const sug = (issueKey: string, confidence: number) => ({ items: [{ issueKey, summary: 's', confidence, reason: 'r' }], source: 'llm' as const, createdAt: 't' });
    await saveCommit(record('a1a1a1a1', { agent: 'Claude Code', suggestions: sug('SHOP-5', 90) }));
    await saveCommit(record('a2a2a2a2', { message: 'x\n\nCo-Authored-By: Claude <noreply@anthropic.com>', suggestions: sug('SHOP-5', 60) }));
    await saveCommit(record('a3a3a3a3', { resolution: 'linked', resolvedIssueKey: 'SHOP-7', suggestions: sug('SHOP-7', 90) }));
    await saveCommit(record('a4a4a4a4', { resolution: 'linked', resolvedIssueKey: 'SHOP-8', suggestions: sug('SHOP-7', 90) }));
    await saveCommit(record('a5a5a5a5', { resolution: 'linked', resolvedIssueKey: 'SHOP-8' }));
    const overview = await getOverview(req());
    expect(overview.counts).toEqual({ untracked: 4, nokey: 3, mistyped: 1, aiAuthored: 2, readyToLink: 1 });
    expect(overview.accuracy).toEqual({ decided: 2, topMatch: 1 });
  });

  it('reports per-repo scan progress and hides a stale running flag', async () => {
    await connectRepo(req(repo));
    await setScanState(repo, { running: true, processed: 12, startedAt: new Date().toISOString() });
    expect((await getOverview(req())).repos[0].scan).toMatchObject({ running: true, processed: 12 });
    await setScanState(repo, { running: true, processed: 12, startedAt: '2026-01-01T00:00:00Z' });
    expect((await getOverview(req())).repos[0].scan.running).toBe(false);
  });

  it('fails cleanly when the page has no project context', async () => {
    expect(await safe(getOverview)(req(undefined, null))).toMatchObject({ ok: false });
  });
});
