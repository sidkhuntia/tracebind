import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/clients/jira', () => ({ canBrowseProject: vi.fn() }));
import { canBrowseProject } from '../../src/clients/jira';
vi.mock('../../src/storage/commits', () => ({ findByHashPrefix: vi.fn(), listByProject: vi.fn() }));
vi.mock('../../src/ranking/suggest', () => ({ suggestForCommit: vi.fn() }));
vi.mock('../../src/ranking/suggest-change', () => ({ suggestForChange: vi.fn() }));
vi.mock('../../src/linking/remote-link', () => ({ linkCommitToIssue: vi.fn(), normalizeIssueKey: vi.fn() }));

import { suggestForCommit } from '../../src/ranking/suggest';
import { listUntrackedAction, suggestIssueAction } from '../../src/rovo/actions';
import { TracebindError } from '../../src/shared/errors';
import type { CommitRecord } from '../../src/shared/types';
import { findByHashPrefix, listByProject } from '../../src/storage/commits';

const record = (over: Partial<CommitRecord> = {}): CommitRecord => ({
  projectKey: 'SHOP',
  repo: { workspace: 'ws', slug: 'api' },
  hash: 'abcdef1234567890',
  shortHash: 'abcdef1',
  message: 'fix session\n\nbody text',
  authorName: 'Ana',
  date: '2026-12-01T10:00:00.000Z',
  url: 'https://bitbucket.org/ws/api/commits/abcdef1234567890',
  files: [],
  status: 'mistyped',
  validKeys: [],
  badKeys: ['shop-3'],
  keyHint: 'SHOP-3',
  resolution: 'open',
  scannedAt: '2026-12-01T10:00:00.000Z',
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(canBrowseProject).mockResolvedValue(true);
});

it('checks Jira access before reading either action’s stored commits', async () => {
  vi.mocked(canBrowseProject).mockResolvedValue(false);
  expect(await listUntrackedAction({ projectKey: 'OPS' })).toMatch(/access/);
  expect(await suggestIssueAction({ projectKey: 'OPS', commitHash: 'abcdef1' })).toMatch(/access/);
  expect(canBrowseProject).toHaveBeenCalledWith('OPS');
  expect(listByProject).not.toHaveBeenCalled();
  expect(findByHashPrefix).not.toHaveBeenCalled();
});

describe('suggestIssueAction', () => {
  const found = () => vi.mocked(findByHashPrefix).mockResolvedValue({ kind: 'found', record: record() });

  it('asks for a project when none is available', async () => {
    expect(await suggestIssueAction({ commitHash: 'abcdef1' })).toBe('Tell me which Jira project to search, for example SHOP.');
    expect(findByHashPrefix).not.toHaveBeenCalled();
  });

  it('prefers the input project key over the Jira context, uppercased', async () => {
    found();
    vi.mocked(suggestForCommit).mockResolvedValue({ items: [], source: 'heuristic', createdAt: 'now' });
    await suggestIssueAction({ commitHash: 'abcdef1', projectKey: ' ops ', context: { jira: { projectKey: 'SHOP' } } });
    expect(findByHashPrefix).toHaveBeenCalledWith('abcdef1', 'OPS');
  });

  it('falls back to the Jira context project key', async () => {
    found();
    vi.mocked(suggestForCommit).mockResolvedValue({ items: [], source: 'heuristic', createdAt: 'now' });
    await suggestIssueAction({ commitHash: 'abcdef1', context: { jira: { projectKey: 'SHOP' } } });
    expect(findByHashPrefix).toHaveBeenCalledWith('abcdef1', 'SHOP');
  });

  it.each(['S', '1SHOP', 'SHOP-1', 'WAYTOOLONGKEY', 'SH OP'])('rejects invalid key %s', async (projectKey) => {
    const result = await suggestIssueAction({ commitHash: 'abcdef1', projectKey });
    expect(result).toContain("isn't a valid Jira project key");
    expect(findByHashPrefix).not.toHaveBeenCalled();
  });

  it('asks for a commit when the hash is missing', async () => {
    expect(await suggestIssueAction({ projectKey: 'SHOP' })).toContain('which commit');
  });

  it('reports a commit it cannot find', async () => {
    vi.mocked(findByHashPrefix).mockResolvedValue({ kind: 'none' });
    expect(await suggestIssueAction({ commitHash: 'abcdef1', projectKey: 'SHOP' })).toBe(
      "I couldn't find commit abcdef1 in SHOP. Check the hash, or run Scan now in Tracebind settings.",
    );
  });

  it('reports an ambiguous prefix', async () => {
    vi.mocked(findByHashPrefix).mockResolvedValue({ kind: 'ambiguous', count: 2 });
    expect(await suggestIssueAction({ commitHash: 'abcdef1', projectKey: 'SHOP' })).toBe(
      'abcdef1 matches 2 commits. Give me at least 10 characters of the hash.',
    );
  });

  it('returns the commit, formatted suggestions and how to apply them', async () => {
    found();
    vi.mocked(suggestForCommit).mockResolvedValue({
      items: [{ issueKey: 'SHOP-3', summary: 'Cart total', confidence: 82, reason: 'Likely intended key' }],
      source: 'llm',
      createdAt: 'now',
    });
    expect(await suggestIssueAction({ commitHash: 'abcdef1', projectKey: 'SHOP' })).toEqual({
      commit: {
        shortHash: 'abcdef1',
        firstLine: 'fix session',
        repo: 'ws/api',
        status: 'mistyped',
        badKeys: ['shop-3'],
        keyHint: 'SHOP-3',
        url: 'https://bitbucket.org/ws/api/commits/abcdef1234567890',
      },
      suggestions: [{ issueKey: 'SHOP-3', summary: 'Cart total', confidence: '82%', reason: 'Likely intended key' }],
      source: 'llm',
      howToApply: 'Open Jira → SHOP → Apps → Tracebind to link it. Nothing is linked until a person approves it.',
    });
  });

  it('returns the user message of a TracebindError', async () => {
    vi.mocked(findByHashPrefix).mockRejectedValue(new TracebindError('invalid_hash', 'Use at least 7 hexadecimal characters of the commit hash.'));
    expect(await suggestIssueAction({ commitHash: 'abc', projectKey: 'SHOP' })).toBe(
      'Use at least 7 hexadecimal characters of the commit hash.',
    );
  });

  it('does not leak unexpected errors', async () => {
    vi.mocked(findByHashPrefix).mockRejectedValue(new Error('secret internals'));
    expect(await suggestIssueAction({ commitHash: 'abcdef1', projectKey: 'SHOP' })).not.toContain('secret');
  });
});

describe('listUntrackedAction', () => {
  it('asks for a project when none is available', async () => {
    expect(await listUntrackedAction({})).toBe('Tell me which Jira project to search, for example SHOP.');
  });

  it('filters to open untracked rows, newest first, capped at 20 with a total', async () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      record({ hash: `h${i}`, shortHash: `s${i}`, date: `2026-12-${String(i + 1).padStart(2, '0')}T00:00:00.000Z` }),
    );
    vi.mocked(listByProject).mockResolvedValue({ records: many });
    const result = (await listUntrackedAction({ context: { jira: { projectKey: 'shop' } } })) as {
      total: number; showing: number; totalIsCapped: boolean; commits: { shortHash: string; date: string }[];
    };
    expect(result.total).toBe(25);
    expect(result.showing).toBe(20);
    expect(result.totalIsCapped).toBe(false);
    expect(result.commits[0]).toMatchObject({ shortHash: 's24', date: '2026-12-25', repo: 'ws/api', keyHint: 'SHOP-3' });
    const filter = vi.mocked(listByProject).mock.calls[0]?.[1];
    expect(filter?.(record())).toBe(true);
    expect(filter?.(record({ status: 'linked' }))).toBe(false);
    expect(filter?.(record({ resolution: 'ignored' }))).toBe(false);
  });

  it('pages until the cap of 500', async () => {
    const page = Array.from({ length: 100 }, (_, i) => record({ hash: `h${i}` }));
    vi.mocked(listByProject).mockResolvedValue({ records: page, nextCursor: 'more' });
    const result = (await listUntrackedAction({ projectKey: 'SHOP' })) as { total: number; totalIsCapped: boolean };
    expect(listByProject).toHaveBeenCalledTimes(5);
    expect(result).toMatchObject({ total: 500, totalIsCapped: true });
  });

  it('returns the user message on failure', async () => {
    vi.mocked(listByProject).mockRejectedValue(new TracebindError('x', 'Storage is unavailable.'));
    expect(await listUntrackedAction({ projectKey: 'SHOP' })).toBe('Storage is unavailable.');
  });
});
