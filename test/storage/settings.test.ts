import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/kvs', async () => (await import('./fake-kvs')).kvsModule);

import {
  connectRepo, disconnectRepo, getProjectForRepo, getReportPageId, getReportSettings, getScanState,
  listConnectedRepos, setReportPageId, setReportSettings, setScanState,
} from '../../src/storage/settings';
import { store } from './fake-kvs';

const repo = { workspace: 'ws', slug: 'shop-api' };

beforeEach(() => store.clear());

describe('repo connections', () => {
  it('connects, lists, filters by project and disconnects', async () => {
    await connectRepo(repo, 'SHOP', 'acc-1');
    await connectRepo({ workspace: 'ws', slug: 'ops-api' }, 'OPS', 'acc-2');
    expect(await getProjectForRepo(repo)).toBe('SHOP');
    const shop = await listConnectedRepos('SHOP');
    expect(shop).toHaveLength(1);
    expect(shop[0]).toMatchObject({ repo, projectKey: 'SHOP', connectedBy: 'acc-1' });
    expect(await listConnectedRepos()).toHaveLength(2);
    await disconnectRepo(repo);
    expect(await getProjectForRepo(repo)).toBeUndefined();
  });

  it('blocks connecting a repo to a second project', async () => {
    await connectRepo(repo, 'OPS', 'acc');
    await expect(connectRepo(repo, 'SHOP', 'acc')).rejects.toMatchObject({ userMessage: 'ws/shop-api is already connected to OPS.' });
  });

  it('keeps the original connection when reconnecting to the same project', async () => {
    await connectRepo(repo, 'SHOP', 'first');
    await connectRepo(repo, 'SHOP', 'second');
    expect((await listConnectedRepos('SHOP'))[0].connectedBy).toBe('first');
  });
});

describe('scan state and report settings', () => {
  it('defaults to an empty scan state and replaces it on write', async () => {
    expect(await getScanState(repo)).toEqual({});
    await setScanState(repo, { lastHash: 'abc', lastScanAt: 'now' });
    await setScanState(repo, { lastError: 'boom' });
    expect(await getScanState(repo)).toEqual({ lastError: 'boom' });
  });

  it('stores report settings and page ids', async () => {
    expect(await getReportSettings('SHOP')).toBeUndefined();
    await setReportSettings('SHOP', { spaceKey: 'ENG', spaceId: '1' });
    expect(await getReportSettings('SHOP')).toEqual({ spaceKey: 'ENG', spaceId: '1' });
    expect(await getReportPageId('SHOP', '2026-W51')).toBeUndefined();
    await setReportPageId('SHOP', '2026-W51', '99');
    expect(await getReportPageId('SHOP', '2026-W51')).toBe('99');
  });
});
