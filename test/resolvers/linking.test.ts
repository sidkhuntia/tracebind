import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/kvs', async () => (await import('../storage/fake-kvs')).kvsModule);
vi.mock('../../src/clients/jira', () => ({
  hasProjectAdmin: vi.fn(),
  getIssue: vi.fn(),
  createRemoteLink: vi.fn(),
  createIssue: vi.fn(),
  getCreateMetaTypes: vi.fn(),
  getCreateMetaFields: vi.fn(),
}));
vi.mock('../../src/ranking/suggest', () => ({ suggestForCommit: vi.fn() }));
vi.mock('../../src/report/publish-report', () => ({ publishReportForProject: vi.fn() }));

import { createIssue, createRemoteLink, getCreateMetaFields, getCreateMetaTypes, getIssue, hasProjectAdmin } from '../../src/clients/jira';
import { suggestForCommit } from '../../src/ranking/suggest';
import { publishReportForProject } from '../../src/report/publish-report';
import { ADMIN_ONLY_MESSAGE, safe, type ResolverRequest } from '../../src/resolvers/context';
import { createTicket, getCreateForm, linkCommit } from '../../src/resolvers/linking';
import { publishReportNow } from '../../src/resolvers/report';
import { getSuggestions } from '../../src/resolvers/suggestions';
import { TracebindError } from '../../src/shared/errors';
import type { CommitRecord, SuggestionSet } from '../../src/shared/types';
import { getCommitById, saveCommit } from '../../src/storage/commits';
import { store } from '../storage/fake-kvs';
import { rawCreateMeta } from '../linking/createmeta-fixture';

const repo = { workspace: 'ws', slug: 'shop-api' };
const ID = 'ws:shop-api:aaaaaaa1';
const OTHER_ID = 'ws:shop-api:9999999a';

function req<P>(payload?: P, project: string | null = 'SHOP', projectId?: string): ResolverRequest<P> {
  const projectContext = project ? { project: { key: project, ...(projectId ? { id: projectId } : {}) } } : {};
  return { payload, context: { accountId: 'user-1', extension: projectContext } };
}

function record(hash: string, over: Partial<CommitRecord> = {}): CommitRecord {
  return {
    projectKey: 'SHOP', repo, hash, shortHash: hash.slice(0, 7), message: 'Handle expired session\n\nlong body', authorName: 'Ada',
    date: '2026-12-01T00:00:00Z', url: `https://bb/${hash}`, files: ['src/auth/session.ts'], status: 'nokey', validKeys: [], badKeys: [],
    resolution: 'open', scannedAt: '2026-12-02T00:00:00Z', ...over,
  };
}

const resolution = async (id: string) => (await getCommitById(id))?.resolution;
const errorOf = async <T>(run: Promise<{ ok: boolean } & T>) => {
  const result = (await run) as { ok: boolean; error?: string };
  return result.ok ? undefined : result.error;
};

const requiredOnly = rawCreateMeta.filter((f) => (f as { fieldId: string }).fieldId !== 'customfield_10004');
const typesMeta = [{ id: '10', name: 'Task', subtask: false }, { id: '11', name: 'Bug', subtask: false }];

beforeEach(async () => {
  store.clear();
  vi.mocked(hasProjectAdmin).mockReset().mockResolvedValue(true);
  vi.mocked(getIssue).mockReset().mockResolvedValue({ key: 'SHOP-4', summary: 's', status: 'To Do' });
  vi.mocked(createRemoteLink).mockReset().mockResolvedValue(undefined);
  vi.mocked(createIssue).mockReset().mockResolvedValue({ key: 'SHOP-21' });
  vi.mocked(getCreateMetaTypes).mockReset().mockResolvedValue(typesMeta);
  vi.mocked(getCreateMetaFields).mockReset().mockResolvedValue(requiredOnly);
  vi.mocked(suggestForCommit).mockReset();
  vi.mocked(publishReportForProject).mockReset().mockResolvedValue({ pageUrl: 'https://site/wiki/page' });
  await saveCommit(record('aaaaaaa1'));
  await saveCommit(record('9999999a', { projectKey: 'OPS' }));
});

describe('getSuggestions', () => {
  const set: SuggestionSet = { items: [{ issueKey: 'SHOP-4', summary: 's', confidence: 80, reason: 'r' }], source: 'heuristic', createdAt: 't' };

  it('returns suggestions for any viewer and forwards refresh', async () => {
    vi.mocked(hasProjectAdmin).mockResolvedValue(false);
    vi.mocked(suggestForCommit).mockResolvedValue(set);
    expect(await safe(getSuggestions)(req({ id: ID, refresh: true }))).toEqual({ ok: true, data: set });
    expect(suggestForCommit).toHaveBeenCalledWith(expect.objectContaining({ hash: 'aaaaaaa1' }), { refresh: true });
  });

  it('refuses a commit from another project', async () => {
    expect(await errorOf(safe(getSuggestions)(req({ id: OTHER_ID })))).toBe('That commit belongs to another project.');
    expect(suggestForCommit).not.toHaveBeenCalled();
  });
});

describe('linkCommit', () => {
  it('links, records the resolution and returns the key', async () => {
    expect(await safe(linkCommit)(req({ id: ID, issueKey: 'shop-4' }))).toEqual({ ok: true, data: { issueKey: 'SHOP-4' } });
    expect(await resolution(ID)).toBe('linked');
  });

  it('rejects a malformed key before calling Jira', async () => {
    expect(await errorOf(safe(linkCommit)(req({ id: ID, issueKey: 'not a key' })))).toContain('is not an issue key');
    expect(getIssue).not.toHaveBeenCalled();
  });

  it('explains a missing issue', async () => {
    vi.mocked(getIssue).mockRejectedValue(new TracebindError('http_404', 'Jira (404) nope'));
    expect(await errorOf(safe(linkCommit)(req({ id: ID, issueKey: 'SHOP-99' })))).toBe("SHOP-99 doesn't exist or you can't see it.");
    expect(await resolution(ID)).toBe('open');
  });

  it('leaves the commit open when the remote link fails', async () => {
    vi.mocked(createRemoteLink).mockRejectedValue(new TracebindError('http_403', 'Jira (403) denied access.'));
    expect(await errorOf(safe(linkCommit)(req({ id: ID, issueKey: 'SHOP-4' })))).toContain("Couldn't add the commit link to SHOP-4");
    expect(await resolution(ID)).toBe('open');
  });

  it('refuses another project\'s commit', async () => {
    expect(await errorOf(safe(linkCommit)(req({ id: OTHER_ID, issueKey: 'SHOP-4' })))).toBe('That commit belongs to another project.');
    expect(createRemoteLink).not.toHaveBeenCalled();
  });
});

describe('getCreateForm', () => {
  it('defaults to Task, prefills fields and builds a create url from the project id', async () => {
    const result = await safe(getCreateForm)(req({ id: ID }, 'SHOP', '10000'));
    expect(result.ok && result.data).toMatchObject({
      issueTypes: [{ id: '10', name: 'Task' }, { id: '11', name: 'Bug' }],
      issueTypeId: '10',
      jiraCreateUrl: '/secure/CreateIssue!default.jspa?pid=10000&issuetype=10',
    });
    const fields = result.ok ? result.data.fields : [];
    expect(fields.find((f) => f.fieldId === 'summary')?.defaultValue).toBe('Handle expired session');
    expect(getCreateMetaFields).toHaveBeenCalledWith('SHOP', '10', 'user');
  });

  it('loads the requested issue type', async () => {
    const result = await safe(getCreateForm)(req({ id: ID, issueTypeId: '11' }));
    expect(result.ok && result.data.issueTypeId).toBe('11');
  });

  it('marks required fields it cannot render as unsupported', async () => {
    vi.mocked(getCreateMetaFields).mockResolvedValue(rawCreateMeta);
    const result = await safe(getCreateForm)(req({ id: ID }));
    expect(result.ok && result.data.fields.find((f) => f.fieldId === 'customfield_10004')?.kind).toBe('unsupported');
  });

  it('refuses another project\'s commit', async () => {
    expect(await errorOf(safe(getCreateForm)(req({ id: OTHER_ID })))).toBe('That commit belongs to another project.');
  });
});

describe('createTicket', () => {
  const values = { summary: 'Handle expired session', customfield_10002: '30' };

  it('creates the issue, links the commit and records the resolution', async () => {
    expect(await safe(createTicket)(req({ id: ID, issueTypeId: '10', values }))).toEqual({ ok: true, data: { issueKey: 'SHOP-21' } });
    expect(createIssue).toHaveBeenCalledWith(expect.objectContaining({ project: { key: 'SHOP' }, issuetype: { id: '10' }, customfield_10002: { id: '30' } }), 'user');
    expect(createRemoteLink).toHaveBeenCalledWith('SHOP-21', expect.objectContaining({ relationship: 'commit' }), 'user');
    expect(await getCommitById(ID)).toMatchObject({ resolution: 'created', resolvedIssueKey: 'SHOP-21' });
  });

  it('returns a warning and still records the ticket when the link fails', async () => {
    vi.mocked(createRemoteLink).mockRejectedValue(new TracebindError('http_403', 'Jira (403) denied access.'));
    expect(await safe(createTicket)(req({ id: ID, issueTypeId: '10', values }))).toEqual({
      ok: true,
      data: { issueKey: 'SHOP-21', warning: "Created SHOP-21, but couldn't add the commit link: Jira (403) denied access. Use Link in Resolved to retry." },
    });
    expect(await getCommitById(ID)).toMatchObject({ resolution: 'created', resolvedIssueKey: 'SHOP-21' });
  });

  it('retries the remote link without creating another issue or losing the creation record', async () => {
    vi.mocked(createRemoteLink).mockRejectedValueOnce(new Error('Unavailable'));
    await safe(createTicket)(req({ id: ID, issueTypeId: '10', values }));
    const before = await getCommitById(ID);
    expect(await safe(linkCommit)(req({ id: ID, issueKey: 'SHOP-21' }))).toEqual({
      ok: true, data: { issueKey: 'SHOP-21' },
    });
    expect(createIssue).toHaveBeenCalledTimes(1);
    expect(createRemoteLink).toHaveBeenCalledTimes(2);
    expect(await getCommitById(ID)).toEqual(before);
  });

  it('rejects a missing required field by name without creating anything', async () => {
    expect(await errorOf(safe(createTicket)(req({ id: ID, issueTypeId: '10', values: { summary: 'x' } })))).toBe('Team is required.');
    expect(createIssue).not.toHaveBeenCalled();
    expect(await resolution(ID)).toBe('open');
  });

  it('rejects an unsupported required field using the server-side metadata', async () => {
    vi.mocked(getCreateMetaFields).mockResolvedValue(rawCreateMeta);
    expect(await errorOf(safe(createTicket)(req({ id: ID, issueTypeId: '10', values })))).toBe(
      "This project needs Region, which Tracebind can't fill in. Create the ticket in Jira instead.",
    );
    expect(createIssue).not.toHaveBeenCalled();
  });

  it('rejects bad input shapes and non-numeric issue type ids', async () => {
    expect((await safe(createTicket)(req({ id: ID, issueTypeId: '10', values: 'nope' }))).ok).toBe(false);
    expect((await safe(createTicket)(req({ id: ID, issueTypeId: '../x', values }))).ok).toBe(false);
    expect((await safe(createTicket)(req({ id: ID, values }))).ok).toBe(false);
    expect(createIssue).not.toHaveBeenCalled();
  });

  it('refuses another project\'s commit', async () => {
    expect(await errorOf(safe(createTicket)(req({ id: OTHER_ID, issueTypeId: '10', values })))).toBe('That commit belongs to another project.');
    expect(createIssue).not.toHaveBeenCalled();
  });
});

describe('publishReportNow', () => {
  it('publishes for admins', async () => {
    expect(await safe(publishReportNow)(req({}))).toEqual({ ok: true, data: { pageUrl: 'https://site/wiki/page' } });
    expect(publishReportForProject).toHaveBeenCalledWith('SHOP');
  });

  it('blocks non-admins before touching Confluence', async () => {
    vi.mocked(hasProjectAdmin).mockResolvedValue(false);
    expect(await safe(publishReportNow)(req({}))).toEqual({ ok: false, error: ADMIN_ONLY_MESSAGE });
    expect(publishReportForProject).not.toHaveBeenCalled();
  });
});
