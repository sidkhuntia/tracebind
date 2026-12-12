import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('@forge/events', () => ({
  Queue: class {
    push = push;
  },
}));
vi.mock('../../src/clients/bitbucket', () => ({ getMainBranch: vi.fn() }));
vi.mock('../../src/storage/settings', () => ({ listConnectedRepos: vi.fn(), getScanState: vi.fn(), setScanState: vi.fn() }));

import { getMainBranch } from '../../src/clients/bitbucket';
import { listConnectedRepos, getScanState, setScanState } from '../../src/storage/settings';
import { runBackfill } from '../../src/scanner/backfill';
import { TracebindError } from '../../src/shared/errors';

const a = { workspace: 'ws', slug: 'a' };
const b = { workspace: 'ws', slug: 'b' };
const conn = (repo: typeof a) => ({ repo, projectKey: 'SHOP', connectedBy: 'u', connectedAt: 't' });

beforeEach(() => {
  push.mockReset();
  vi.mocked(listConnectedRepos).mockReset().mockResolvedValue([conn(a), conn(b)]);
  vi.mocked(getMainBranch).mockReset().mockResolvedValue('main');
  vi.mocked(getScanState).mockReset().mockImplementation(async (r) => (r.slug === 'a' ? { lastHash: 'h1' } : {}));
  vi.mocked(setScanState).mockReset();
});

describe('runBackfill', () => {
  it('enqueues exclude=lastHash when known, else the last 90 days', async () => {
    expect(await runBackfill()).toBe(2);
    expect(push).toHaveBeenCalledWith([
      { body: { repo: a, include: 'main', exclude: 'h1' } },
      { body: { repo: b, include: 'main', sinceDays: 90 } },
    ]);
  });

  it('records the error and continues when one repo fails', async () => {
    vi.mocked(getMainBranch).mockRejectedValueOnce(new TracebindError('http_404', 'repo missing'));
    expect(await runBackfill()).toBe(1);
    expect(setScanState).toHaveBeenCalledWith(a, { lastHash: 'h1', lastError: 'repo missing' });
  });

  it('does not touch the queue when nothing is connected', async () => {
    vi.mocked(listConnectedRepos).mockResolvedValue([]);
    expect(await runBackfill()).toBe(0);
    expect(push).not.toHaveBeenCalled();
  });
});
