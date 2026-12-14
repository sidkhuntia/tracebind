import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BbCommit, ScanJob } from '../../src/shared/types';

vi.mock('../../src/clients/bitbucket', () => ({ listCommits: vi.fn(), getDiffstat: vi.fn(), getMainBranch: vi.fn() }));
vi.mock('../../src/clients/jira', () => ({ listProjectKeys: vi.fn(), bulkFetchIssues: vi.fn() }));
vi.mock('../../src/scanner/auto-suggest', () => ({ autoSuggestBacklog: vi.fn() }));
vi.mock('../../src/storage/commits', () => ({ saveCommit: vi.fn(), commitId: vi.fn() }));
vi.mock('../../src/storage/settings', () => ({
  getProjectForRepo: vi.fn(),
  getScanState: vi.fn(),
  setScanState: vi.fn(),
  listConnectedRepos: vi.fn(),
}));

import { getDiffstat, listCommits } from '../../src/clients/bitbucket';
import { bulkFetchIssues, listProjectKeys } from '../../src/clients/jira';
import { saveCommit } from '../../src/storage/commits';
import { getProjectForRepo, getScanState, setScanState } from '../../src/storage/settings';
import { autoSuggestBacklog } from '../../src/scanner/auto-suggest';
import { scanRange } from '../../src/scanner/scan-range';
import { TracebindError } from '../../src/shared/errors';

const repo = { workspace: 'ws', slug: 'api' };
const job: ScanJob = { repo, include: 'main' };

const bb = (hash: string, message: string, parents = ['p']): BbCommit => ({
  hash,
  message,
  date: '2026-12-01T00:00:00Z',
  authorName: 'Ada',
  parents,
  url: `https://bitbucket.org/ws/api/commits/${hash}`,
});

const COMMITS = [
  bb('aaaaaaa1111', 'SHOP-1 linked'),
  bb('bbbbbbb2222', 'shop-3 lower'),
  bb('ccccccc3333', 'no key at all'),
  bb('ddddddd4444', 'Merge branch', ['p', 'q']),
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getProjectForRepo).mockResolvedValue('SHOP');
  vi.mocked(getScanState).mockResolvedValue({ lastHash: 'old' });
  vi.mocked(listCommits).mockResolvedValue(COMMITS);
  vi.mocked(listProjectKeys).mockResolvedValue(['SHOP']);
  vi.mocked(bulkFetchIssues).mockResolvedValue({
    found: new Map([
      ['SHOP-1', { key: 'SHOP-1', summary: 's', status: 'To Do' }],
      ['SHOP-3', { key: 'SHOP-3', summary: 's', status: 'To Do' }],
    ]),
    missing: [],
  });
  vi.mocked(getDiffstat).mockResolvedValue(['src/a.ts']);
});

describe('scanRange', () => {
  it('throws a TracebindError when the repo is not connected', async () => {
    vi.mocked(getProjectForRepo).mockResolvedValue(undefined);
    await expect(scanRange(job)).rejects.toBeInstanceOf(TracebindError);
    expect(listCommits).not.toHaveBeenCalled();
  });

  it('classifies, fetches diffstat for every non-merge commit and saves each', async () => {
    const summary = await scanRange(job);
    expect(summary).toEqual({ scanned: 4, linked: 1, mistyped: 1, nokey: 1, skipped: 1 });
    expect(listProjectKeys).toHaveBeenCalledTimes(1);
    expect(bulkFetchIssues).toHaveBeenCalledTimes(1);
    expect(vi.mocked(bulkFetchIssues).mock.calls[0][0].sort()).toEqual(['SHOP-1', 'SHOP-3']);
    expect(getDiffstat).toHaveBeenCalledTimes(3);
    expect(saveCommit).toHaveBeenCalledTimes(3);
  });

  it('builds records with open resolution, hint and files', async () => {
    await scanRange({ ...job, branch: 'feature/x' });
    const records = vi.mocked(saveCommit).mock.calls.map(([rec]) => rec);
    const mistyped = records.find((r) => r.hash === 'bbbbbbb2222');
    expect(mistyped).toMatchObject({
      projectKey: 'SHOP',
      shortHash: 'bbbbbbb',
      status: 'mistyped',
      badKeys: ['shop-3'],
      keyHint: 'SHOP-3',
      files: ['src/a.ts'],
      resolution: 'open',
      branch: 'feature/x',
    });
    // Linked commits keep their files too: they feed sibling-commit ranking.
    expect(records.find((r) => r.hash === 'aaaaaaa1111')?.files).toEqual(['src/a.ts']);
  });

  it('moves the scan cursor only for unbranched jobs', async () => {
    await scanRange(job);
    expect(setScanState).toHaveBeenLastCalledWith(repo, expect.objectContaining({ lastHash: 'aaaaaaa1111' }));
    await scanRange({ ...job, branch: 'feature/x' });
    expect(setScanState).toHaveBeenLastCalledWith(repo, expect.objectContaining({ lastHash: 'old' }));
  });

  it('clears lastError on success', async () => {
    vi.mocked(getScanState).mockResolvedValue({ lastHash: 'old', lastError: 'boom' });
    await scanRange(job);
    expect(vi.mocked(setScanState).mock.calls[0][1]).not.toHaveProperty('lastError');
  });

  it('keeps going when a diffstat call fails', async () => {
    vi.mocked(getDiffstat).mockRejectedValue(new TracebindError('http_404', 'nope'));
    const summary = await scanRange(job);
    expect(summary.nokey).toBe(1);
    expect(saveCommit).toHaveBeenCalledTimes(3);
  });

  it('records scan progress when the job finishes', async () => {
    vi.mocked(getScanState).mockResolvedValue({ lastHash: 'old', running: true, startedAt: '2026-12-01T00:00:00.000Z' });
    await scanRange(job);
    expect(setScanState).toHaveBeenLastCalledWith(
      repo,
      expect.objectContaining({ running: false, processed: 4, startedAt: '2026-12-01T00:00:00.000Z', finishedAt: expect.any(String) }),
    );
  });

  it('stores the detected agent on the record', async () => {
    vi.mocked(listCommits).mockResolvedValue([
      bb('fffffff6666', 'Add thing\n\nCo-Authored-By: Claude <noreply@anthropic.com>'),
      bb('1111111aaaa', 'Plain human commit'),
    ]);
    await scanRange(job);
    const records = vi.mocked(saveCommit).mock.calls.map(([rec]) => rec);
    expect(records.find((r) => r.hash === 'fffffff6666')?.agent).toBe('Claude Code');
    expect(records.find((r) => r.hash === '1111111aaaa')).not.toHaveProperty('agent');
  });

  it('hands the saved records to auto-suggest after saving, and survives it failing', async () => {
    await scanRange(job);
    const [handedProject, handed] = vi.mocked(autoSuggestBacklog).mock.calls[0];
    expect(handedProject).toBe('SHOP');
    expect(handed.map((r) => r.hash).sort()).toEqual(['aaaaaaa1111', 'bbbbbbb2222', 'ccccccc3333']);
    expect(vi.mocked(autoSuggestBacklog).mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(setScanState).mock.invocationCallOrder[0]);

    vi.mocked(autoSuggestBacklog).mockRejectedValue(new Error('llm down'));
    await expect(scanRange(job)).resolves.toMatchObject({ scanned: 4 });
  });

  it('does nothing but record state for an empty range', async () => {
    vi.mocked(listCommits).mockResolvedValue([]);
    const summary = await scanRange(job);
    expect(summary.scanned).toBe(0);
    expect(listProjectKeys).not.toHaveBeenCalled();
    expect(setScanState).toHaveBeenCalledTimes(1);
  });

  it('skips bulkFetch when no commit has a key-shaped token', async () => {
    vi.mocked(listCommits).mockResolvedValue([bb('eeeeeee5555', 'plain')]);
    await scanRange(job);
    expect(bulkFetchIssues).not.toHaveBeenCalled();
  });
});
