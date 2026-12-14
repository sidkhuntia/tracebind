import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/clients/jira', () => ({ canBrowseProject: vi.fn() }));
vi.mock('../../src/storage/commits', () => ({ findByHashPrefix: vi.fn(), listByProject: vi.fn() }));
vi.mock('../../src/ranking/suggest', () => ({ suggestForCommit: vi.fn() }));
vi.mock('../../src/ranking/suggest-change', () => ({ suggestForChange: vi.fn() }));
vi.mock('../../src/linking/remote-link', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/linking/remote-link')>()),
  linkCommitToIssue: vi.fn(),
}));

import { canBrowseProject } from '../../src/clients/jira';
import { linkCommitToIssue } from '../../src/linking/remote-link';
import { suggestForChange } from '../../src/ranking/suggest-change';
import { linkCommitAction, suggestIssueForChangeAction } from '../../src/rovo/actions';
import { TracebindError } from '../../src/shared/errors';
import type { CommitRecord } from '../../src/shared/types';
import { findByHashPrefix } from '../../src/storage/commits';

const record = (over: Partial<CommitRecord> = {}): CommitRecord => ({
  projectKey: 'SHOP',
  repo: { workspace: 'ws', slug: 'api' },
  hash: 'abcdef1234567890',
  shortHash: 'abcdef1',
  message: 'fix session\n\nbody',
  authorName: 'Ana',
  date: '2026-12-01T10:00:00.000Z',
  url: 'https://bitbucket.org/ws/api/commits/abcdef1234567890',
  files: [],
  status: 'nokey',
  validKeys: [],
  badKeys: [],
  resolution: 'open',
  scannedAt: '2026-12-01T10:00:00.000Z',
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(canBrowseProject).mockResolvedValue(true);
});

describe('suggestIssueForChangeAction', () => {
  it('asks for a message when it is missing', async () => {
    expect(await suggestIssueForChangeAction({ projectKey: 'SHOP', message: '  ' })).toContain('commit message');
    expect(suggestForChange).not.toHaveBeenCalled();
  });

  it('refuses without project access', async () => {
    vi.mocked(canBrowseProject).mockResolvedValue(false);
    expect(await suggestIssueForChangeAction({ projectKey: 'SHOP', message: 'x' })).toMatch(/access/);
    expect(suggestForChange).not.toHaveBeenCalled();
  });

  it('passes inputs through using the context project', async () => {
    const answer = { projectKey: 'SHOP', alreadyTracked: { issueKey: 'SHOP-3', summary: 's' } };
    vi.mocked(suggestForChange).mockResolvedValue(answer as never);
    const result = await suggestIssueForChangeAction({ message: ' add cart ', files: 'a.ts', branch: ' main ', context: { jira: { projectKey: 'shop' } } });
    expect(result).toBe(answer);
    expect(suggestForChange).toHaveBeenCalledWith({ projectKey: 'SHOP', message: 'add cart', files: 'a.ts', diff: undefined, branch: 'main' });
  });

  it('turns errors into user messages', async () => {
    vi.mocked(suggestForChange).mockRejectedValue(new TracebindError('x', 'Jira is down.'));
    expect(await suggestIssueForChangeAction({ projectKey: 'SHOP', message: 'x' })).toBe('Jira is down.');
  });
});

describe('linkCommitAction', () => {
  const found = (over: Partial<CommitRecord> = {}) =>
    vi.mocked(findByHashPrefix).mockResolvedValue({ kind: 'found', record: record(over) });
  const ctx = { context: { accountId: 'acc-1' } };

  it('requires a commit hash and an issue key', async () => {
    expect(await linkCommitAction({ projectKey: 'SHOP', issueKey: 'SHOP-1' })).toContain('which commit');
    expect(await linkCommitAction({ projectKey: 'SHOP', commitHash: 'abcdef1' })).toContain('which issue');
    expect(linkCommitToIssue).not.toHaveBeenCalled();
  });

  it('refuses without project access', async () => {
    vi.mocked(canBrowseProject).mockResolvedValue(false);
    expect(await linkCommitAction({ projectKey: 'SHOP', commitHash: 'abcdef1', issueKey: 'SHOP-1', ...ctx })).toMatch(/access/);
    expect(findByHashPrefix).not.toHaveBeenCalled();
  });

  it('reports unknown and ambiguous hashes', async () => {
    vi.mocked(findByHashPrefix).mockResolvedValue({ kind: 'none' });
    expect(await linkCommitAction({ projectKey: 'SHOP', commitHash: 'abcdef1', issueKey: 'SHOP-1', ...ctx })).toContain("couldn't find");
    vi.mocked(findByHashPrefix).mockResolvedValue({ kind: 'ambiguous', count: 2 });
    expect(await linkCommitAction({ projectKey: 'SHOP', commitHash: 'abcdef1', issueKey: 'SHOP-1', ...ctx })).toContain('matches 2 commits');
    expect(linkCommitToIssue).not.toHaveBeenCalled();
  });

  it('names the existing key when the commit is already linked', async () => {
    found({ resolution: 'linked', resolvedIssueKey: 'SHOP-7' });
    expect(await linkCommitAction({ projectKey: 'SHOP', commitHash: 'abcdef1', issueKey: 'SHOP-1', ...ctx })).toContain('SHOP-7');
    found({ status: 'linked', validKeys: ['SHOP-5'] });
    expect(await linkCommitAction({ projectKey: 'SHOP', commitHash: 'abcdef1', issueKey: 'SHOP-1', ...ctx })).toContain('SHOP-5');
    expect(linkCommitToIssue).not.toHaveBeenCalled();
  });

  it('does not link without an account id', async () => {
    found();
    expect(await linkCommitAction({ projectKey: 'SHOP', commitHash: 'abcdef1', issueKey: 'SHOP-1' })).toContain("couldn't tell who you are");
    expect(linkCommitToIssue).not.toHaveBeenCalled();
  });

  it('links and returns the confirmation object', async () => {
    found();
    vi.mocked(linkCommitToIssue).mockResolvedValue({ issueKey: 'SHOP-12' });
    const result = await linkCommitAction({ projectKey: 'SHOP', commitHash: 'abcdef1', issueKey: 'shop-12', ...ctx });
    expect(linkCommitToIssue).toHaveBeenCalledWith(expect.objectContaining({ hash: 'abcdef1234567890' }), 'SHOP-12', 'acc-1');
    expect(result).toEqual({ linked: true, commit: { shortHash: 'abcdef1', firstLine: 'fix session', repo: 'ws/api' }, issueKey: 'SHOP-12' });
  });

  it('rejects a malformed issue key', async () => {
    found();
    expect(await linkCommitAction({ projectKey: 'SHOP', commitHash: 'abcdef1', issueKey: 'nope', ...ctx })).toContain('not an issue key');
    expect(linkCommitToIssue).not.toHaveBeenCalled();
  });
});

describe('invokingAccountId', () => {
  it('reads the user from the payload context, the invocation principal, or the invocation context', async () => {
    const { invokingAccountId } = await import('../../src/rovo/actions');
    expect(invokingAccountId({ context: { accountId: 'a1' } })).toBe('a1');
    expect(invokingAccountId({}, { principal: { accountId: 'a2' } })).toBe('a2');
    expect(invokingAccountId({}, { accountId: 'a3' })).toBe('a3');
    expect(invokingAccountId({}, {})).toBeUndefined();
  });
});
