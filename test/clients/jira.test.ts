import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/api', async () => (await import('./fake-api')).forgeApiModule);
vi.mock('@forge/kvs', async () => (await import('../storage/fake-kvs')).kvsModule);

import { canBrowseProject, bulkFetchIssues, createRemoteLink, hasProjectAdmin, listProjectKeys, searchOpenIssues } from '../../src/clients/jira';
import { store } from '../storage/fake-kvs';
import { jsonResponse, requestJira, routeValue } from './fake-api';

const issue = (key: string) => ({ key, fields: { summary: `Summary ${key}`, status: { name: 'To Do' } } });

beforeEach(() => {
  requestJira.mockReset();
  store.clear();
});

describe('bulkFetchIssues', () => {
  it('makes no call for empty input', async () => {
    const result = await bulkFetchIssues([]);
    expect(requestJira).not.toHaveBeenCalled();
    expect(result.found.size).toBe(0);
    expect(result.missing).toEqual([]);
  });

  it('chunks keys by 100 and reports missing keys', async () => {
    const keys = Array.from({ length: 150 }, (_, i) => `SHOP-${i + 1}`);
    requestJira.mockImplementation(async (_route: unknown, init: { body: string }) => {
      const asked: string[] = JSON.parse(init.body).issueIdsOrKeys;
      return jsonResponse({ issues: asked.filter((k) => k !== 'SHOP-7').map(issue) });
    });
    const { found, missing } = await bulkFetchIssues(keys);
    expect(requestJira).toHaveBeenCalledTimes(2);
    expect(JSON.parse(requestJira.mock.calls[0][1].body).issueIdsOrKeys).toHaveLength(100);
    expect(JSON.parse(requestJira.mock.calls[1][1].body).issueIdsOrKeys).toHaveLength(50);
    expect(found.size).toBe(149);
    expect(found.get('SHOP-1')).toEqual({ key: 'SHOP-1', summary: 'Summary SHOP-1', status: 'To Do' });
    expect(missing).toEqual(['SHOP-7']);
  });
});

describe('listProjectKeys', () => {
  it('pages through projects and caches the result', async () => {
    requestJira
      .mockResolvedValueOnce(jsonResponse({ values: [{ key: 'SHOP' }, { key: 'OPS' }], isLast: false }))
      .mockResolvedValueOnce(jsonResponse({ values: [{ key: 'WEB' }], isLast: true }));
    expect(await listProjectKeys()).toEqual(['SHOP', 'OPS', 'WEB']);
    expect(await listProjectKeys()).toEqual(['SHOP', 'OPS', 'WEB']);
    expect(requestJira).toHaveBeenCalledTimes(2);
  });

  it('refreshes a cache older than an hour', async () => {
    store.set('cache:project-keys', { keys: ['OLD'], at: Date.now() - 2 * 3_600_000 });
    requestJira.mockResolvedValueOnce(jsonResponse({ values: [{ key: 'NEW' }], isLast: true }));
    expect(await listProjectKeys()).toEqual(['NEW']);
  });
});

describe('searchOpenIssues', () => {
  it('follows nextPageToken and maps candidates', async () => {
    const dto = (key: string) => ({ key, fields: { summary: key, labels: ['auth'], components: [{ name: 'api' }], issuetype: { name: 'Bug' }, updated: '2026-12-01' } });
    requestJira
      .mockResolvedValueOnce(jsonResponse({ issues: [dto('SHOP-1')], nextPageToken: 'tok' }))
      .mockResolvedValueOnce(jsonResponse({ issues: [dto('SHOP-2')] }));
    const issues = await searchOpenIssues('SHOP');
    expect(issues.map((i) => i.key)).toEqual(['SHOP-1', 'SHOP-2']);
    expect(issues[0]).toMatchObject({ labels: ['auth'], components: ['api'], issueType: 'Bug' });
    expect(JSON.parse(requestJira.mock.calls[1][1].body).nextPageToken).toBe('tok');
  });

  it('rejects project keys that could break the JQL', async () => {
    await expect(searchOpenIssues('SHOP" OR 1=1')).rejects.toMatchObject({ code: 'invalid_project_key' });
  });
});

describe('writes and permissions', () => {
  it('posts the remote link body', async () => {
    requestJira.mockResolvedValueOnce(jsonResponse({}, 201));
    await createRemoteLink('SHOP-1', { globalId: 'g', relationship: 'commit', application: { type: 't', name: 'Bitbucket' }, object: { url: 'u', title: 't' } }, 'user');
    expect(routeValue(requestJira.mock.calls[0])).toBe('/rest/api/3/issue/SHOP-1/remotelink');
    expect(requestJira.mock.calls[0][1].method).toBe('POST');
  });

  it('reads the project admin permission', async () => {
    requestJira.mockResolvedValueOnce(jsonResponse({ permissions: { ADMINISTER_PROJECTS: { havePermission: true } } }));
    expect(await hasProjectAdmin('SHOP')).toBe(true);
    requestJira.mockResolvedValueOnce(jsonResponse({ permissions: { ADMINISTER_PROJECTS: { havePermission: false } } }));
    expect(await hasProjectAdmin('SHOP')).toBe(false);
  });

  it('maps a 403 to a Jira error', async () => {
    requestJira.mockResolvedValueOnce(jsonResponse({}, 403));
    await expect(hasProjectAdmin('SHOP')).rejects.toMatchObject({ code: 'http_403' });
  });
});

it('checks Browse Projects for the requested key and defaults to denied', async () => {
  requestJira.mockResolvedValueOnce(jsonResponse({ permissions: { BROWSE_PROJECTS: { havePermission: true } } }));
  expect(await canBrowseProject('SHOP')).toBe(true);
  expect(routeValue(requestJira.mock.calls[0])).toBe('/rest/api/3/mypermissions?projectKey=SHOP&permissions=BROWSE_PROJECTS');
  requestJira.mockResolvedValueOnce(jsonResponse({ permissions: {} }));
  expect(await canBrowseProject('SHOP')).toBe(false);
});
