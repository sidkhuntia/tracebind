import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/api', async () => (await import('./fake-api')).forgeApiModule);

import { getDiff, getDiffstat, getMainBranch, listCommits } from '../../src/clients/bitbucket';
import { TracebindError } from '../../src/shared/errors';
import { fetchMock, jsonResponse } from './fake-api';

const repo = { workspace: 'ws', slug: 'shop-api' };
const HOUR = 3_600_000;

function dto(n: number, date = new Date().toISOString()) {
  return { hash: `hash${n}`, message: `msg ${n}`, date, author: { raw: 'Ada Lovelace <ada@example.com>' }, parents: [{ hash: 'p' }], links: { html: { href: `https://bb/${n}` } } };
}

beforeEach(() => {
  fetchMock.mockReset();
  process.env.BITBUCKET_TOKEN = 'test-token';
});

describe('listCommits', () => {
  it('follows next links and maps commits', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ values: [dto(1), dto(2)], next: 'https://api.bitbucket.org/2.0/page2' }))
      .mockResolvedValueOnce(jsonResponse({ values: [dto(3)] }));
    const commits = await listCommits(repo, { include: 'main', exclude: 'abc' });
    expect(commits.map((c) => c.hash)).toEqual(['hash1', 'hash2', 'hash3']);
    expect(commits[0]).toMatchObject({ authorName: 'Ada Lovelace', authorEmail: 'ada@example.com', parents: ['p'], url: 'https://bb/1' });
    const [firstUrl, init] = fetchMock.mock.calls[0];
    expect(firstUrl).toBe('https://api.bitbucket.org/2.0/repositories/ws/shop-api/commits?include=main&pagelen=100&exclude=abc');
    expect(init.headers.Authorization).toBe('Bearer test-token');
  });

  it('stops at max without fetching more pages', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ values: [dto(1), dto(2), dto(3)], next: 'https://api.bitbucket.org/2.0/more' }));
    const commits = await listCommits(repo, { include: 'main', max: 2 });
    expect(commits).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('drops commits older than sinceDays and stops once a page is entirely old', async () => {
    const old = new Date(Date.now() - 10 * 24 * HOUR).toISOString();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ values: [dto(1), dto(2, old)], next: 'https://api.bitbucket.org/2.0/p2' }))
      .mockResolvedValueOnce(jsonResponse({ values: [dto(3, old)], next: 'https://api.bitbucket.org/2.0/p3' }));
    const commits = await listCommits(repo, { include: 'main', sinceDays: 5 });
    expect(commits.map((c) => c.hash)).toEqual(['hash1']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refuses to follow next links to other hosts', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ values: [dto(1)], next: 'https://evil.example.com/steal' }));
    await expect(listCommits(repo, { include: 'main' })).rejects.toBeInstanceOf(TracebindError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('turns a 401 into a message naming the token and scope', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 401));
    const err = await listCommits(repo, { include: 'main' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TracebindError);
    expect((err as TracebindError).userMessage).toContain('BITBUCKET_TOKEN');
    expect((err as TracebindError).userMessage).toContain('read:repository:bitbucket');
    expect((err as TracebindError).userMessage).toContain('401');
  });

  it('explains blocked egress', async () => {
    fetchMock.mockRejectedValueOnce(new Error('not allowed'));
    await expect(listCommits(repo, { include: 'main' })).rejects.toMatchObject({ code: 'bitbucket_unreachable' });
  });
});

describe('getDiffstat', () => {
  it('prefers new.path and falls back to old.path for deletions', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ values: [{ new: { path: 'src/a.ts' }, old: { path: 'src/a.ts' } }, { new: null, old: { path: 'src/gone.ts' } }, { new: { path: 'src/b.ts' }, old: null }] }));
    expect(await getDiffstat(repo, 'abc')).toEqual(['src/a.ts', 'src/gone.ts', 'src/b.ts']);
    expect(fetchMock.mock.calls[0][0]).toContain('/diffstat/abc?pagelen=50');
  });

  it('caps the list at 50 paths', async () => {
    const values = Array.from({ length: 60 }, (_, i) => ({ new: { path: `f${i}` } }));
    fetchMock.mockResolvedValueOnce(jsonResponse({ values }));
    expect(await getDiffstat(repo, 'abc')).toHaveLength(50);
  });
});

describe('getDiff and getMainBranch', () => {
  it('truncates the diff to maxBytes', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse('x'.repeat(10_000)));
    expect(await getDiff(repo, 'abc')).toHaveLength(4096);
    fetchMock.mockResolvedValueOnce(jsonResponse('short'));
    expect(await getDiff(repo, 'abc', 100)).toBe('short');
  });

  it('reads the main branch name', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ mainbranch: { name: 'main' } }));
    expect(await getMainBranch(repo)).toBe('main');
  });

  it('explains an empty repo', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ mainbranch: null }));
    await expect(getMainBranch(repo)).rejects.toMatchObject({ code: 'bitbucket_no_mainbranch' });
  });
});
