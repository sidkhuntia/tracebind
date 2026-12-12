import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/kvs', async () => (await import('../storage/fake-kvs')).kvsModule);
vi.mock('../../src/clients/jira', () => ({ getIssue: vi.fn(), createRemoteLink: vi.fn() }));

import { createRemoteLink, getIssue } from '../../src/clients/jira';
import { linkCommitToIssue, normalizeIssueKey, remoteLinkBody } from '../../src/linking/remote-link';
import { TracebindError } from '../../src/shared/errors';
import type { CommitRecord } from '../../src/shared/types';
import { getCommitById, saveCommit } from '../../src/storage/commits';
import { store } from '../storage/fake-kvs';

const record: CommitRecord = {
  projectKey: 'SHOP', repo: { workspace: 'ws', slug: 'shop-api' }, hash: 'abc1234def', shortHash: 'abc1234',
  message: 'Handle expired session\n\nbody', authorName: 'Ada', date: '2026-12-01T00:00:00Z', url: 'https://bb.test/c/abc1234def',
  files: [], status: 'nokey', validKeys: [], badKeys: [], resolution: 'open', scannedAt: '2026-12-02T00:00:00Z',
};

beforeEach(async () => {
  store.clear();
  vi.mocked(getIssue).mockReset().mockResolvedValue({ key: 'SHOP-4', summary: 's', status: 'To Do' });
  vi.mocked(createRemoteLink).mockReset().mockResolvedValue(undefined);
  await saveCommit(record);
});

describe('remoteLinkBody', () => {
  it('builds a stable global id, the commit relationship and a Bitbucket application', () => {
    expect(remoteLinkBody(record)).toEqual({
      globalId: 'tracebind:commit:ws/shop-api@abc1234def',
      relationship: 'commit',
      application: { type: 'com.atlassian.bitbucket', name: 'Bitbucket' },
      object: { url: 'https://bb.test/c/abc1234def', title: 'abc1234 Handle expired session', summary: 'ws/shop-api · Ada' },
    });
  });

  it('caps the title at 255 characters', () => {
    expect(remoteLinkBody({ ...record, message: 'y'.repeat(400) }).object.title).toHaveLength(255);
  });
});

describe('normalizeIssueKey', () => {
  it('uppercases and trims valid keys', () => {
    expect(normalizeIssueKey(' shop-12 ')).toBe('SHOP-12');
  });

  it('rejects anything that is not a key', () => {
    for (const bad of ['', 'SHOP', '12', 'SHOP-', 'S-1', 'SHOP-1; DROP', '../x']) expect(() => normalizeIssueKey(bad)).toThrow(TracebindError);
  });
});

describe('linkCommitToIssue', () => {
  const id = 'ws:shop-api:abc1234def';

  it('checks the issue as the user, links as the user and records the resolution', async () => {
    await expect(linkCommitToIssue(record, 'shop-4', 'user-1')).resolves.toEqual({ issueKey: 'SHOP-4' });
    expect(getIssue).toHaveBeenCalledWith('SHOP-4', 'user');
    expect(createRemoteLink).toHaveBeenCalledWith('SHOP-4', expect.objectContaining({ relationship: 'commit' }), 'user');
    expect(await getCommitById(id)).toMatchObject({ resolution: 'linked', resolvedIssueKey: 'SHOP-4', resolvedBy: 'user-1' });
  });

  it('turns a 404 into a friendly message and writes nothing', async () => {
    vi.mocked(getIssue).mockRejectedValue(new TracebindError('http_404', 'Jira (404) not found'));
    await expect(linkCommitToIssue(record, 'SHOP-99', 'user-1')).rejects.toThrow("SHOP-99 doesn't exist or you can't see it.");
    expect(createRemoteLink).not.toHaveBeenCalled();
    expect((await getCommitById(id))?.resolution).toBe('open');
  });

  it('keeps the resolution unchanged when the remote link fails', async () => {
    vi.mocked(createRemoteLink).mockRejectedValue(new TracebindError('http_403', 'Jira (403) denied access.'));
    await expect(linkCommitToIssue(record, 'SHOP-4', 'user-1')).rejects.toThrow(/Couldn't add the commit link to SHOP-4: Jira \(403\) denied access\./);
    expect((await getCommitById(id))?.resolution).toBe('open');
  });
});
