import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  findSpaceId: vi.fn(), getPageVersion: vi.fn(), createPage: vi.fn(), updatePage: vi.fn(),
  listByProject: vi.fn(), listConnectedRepos: vi.fn(), getReportSettings: vi.fn(), getReportPageId: vi.fn(), setReportPageId: vi.fn(),
}));
vi.mock('../../src/clients/confluence', () => ({ findSpaceId: m.findSpaceId, getPageVersion: m.getPageVersion, createPage: m.createPage, updatePage: m.updatePage }));
vi.mock('../../src/storage/commits', () => ({ listByProject: m.listByProject }));
vi.mock('../../src/storage/settings', () => ({
  listConnectedRepos: m.listConnectedRepos, getReportSettings: m.getReportSettings, getReportPageId: m.getReportPageId, setReportPageId: m.setReportPageId,
}));

import { publishReportForProject, publishWeeklyReport } from '../../src/report/publish-report';
import { TracebindError } from '../../src/shared/errors';

const NOW = new Date('2026-12-16T09:00:00Z');
const settings = { spaceKey: 'ENG', spaceId: '1', parentPageId: '77' };
const record = (over: object) => ({
  projectKey: 'SHOP', repo: { workspace: 'a', slug: 'b' }, hash: 'h', shortHash: 'abc1234', message: 'm', authorName: 'x',
  date: '2026-12-10T00:00:00Z', url: 'https://x.test/c', files: [], status: 'nokey', validKeys: [], badKeys: [], resolution: 'open', scannedAt: '', ...over,
});

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.getReportSettings.mockResolvedValue(settings);
  m.getReportPageId.mockResolvedValue(undefined);
  m.listByProject.mockImplementation(async (_p, filter) => ({ records: [record({}), record({ status: 'linked' }), record({ resolution: 'ignored' })].filter(filter) }));
  m.findSpaceId.mockResolvedValue('1');
  m.createPage.mockResolvedValue({ id: 'p1', url: 'https://w/p1' });
  m.updatePage.mockResolvedValue({ id: 'p9', url: 'https://w/p9' });
});

describe('publishReportForProject', () => {
  it('creates a page and stores its id', async () => {
    await expect(publishReportForProject('SHOP', NOW)).resolves.toEqual({ pageUrl: 'https://w/p1' });
    const arg = m.createPage.mock.calls[0][0];
    expect(arg).toMatchObject({ spaceId: '1', parentId: '77', title: 'Tracebind: untracked work in SHOP, week of 2026-12-14' });
    expect(arg.storage).toContain('1 (1 no key');
    expect(m.setReportPageId).toHaveBeenCalledWith('SHOP', '2026-W51', 'p1');
  });

  it('lists waives and linked commits decided during the report week only', async () => {
    const all = [
      record({ resolution: 'ignored', shortHash: 'wvd1111', waiveReason: 'docs', waiveNote: 'README only', resolvedAt: '2026-12-15T10:00:00Z' }),
      record({ resolution: 'ignored', shortHash: 'old2222', waiveReason: 'revert', resolvedAt: '2026-12-07T10:00:00Z' }),
      record({ resolution: 'linked', resolvedIssueKey: 'SHOP-1', resolvedAt: '2026-12-16T08:00:00Z' }),
      record({ resolution: 'created', resolvedIssueKey: 'SHOP-2', resolvedAt: '2026-12-20T23:59:00Z' }),
      record({ resolution: 'linked', resolvedIssueKey: 'SHOP-3', resolvedAt: '2026-12-21T00:00:00Z' }),
    ];
    m.listByProject.mockImplementation(async (_p, filter) => ({ records: all.filter(filter) }));
    await publishReportForProject('SHOP', NOW);
    const storage = m.createPage.mock.calls[0][0].storage as string;
    expect(storage).toContain('Waived with a reason');
    expect(storage).toContain('wvd1111');
    expect(storage).toContain('Docs only');
    expect(storage).toContain('README only');
    expect(storage).not.toContain('old2222');
    expect(storage).toContain('Linked this week: 2.');
  });

  it('updates the existing page with version + 1', async () => {
    m.getReportPageId.mockResolvedValue('p9');
    m.getPageVersion.mockResolvedValue(4);
    await expect(publishReportForProject('SHOP', NOW)).resolves.toEqual({ pageUrl: 'https://w/p9' });
    expect(m.updatePage).toHaveBeenCalledWith(expect.objectContaining({ id: 'p9', version: 5 }));
    expect(m.createPage).not.toHaveBeenCalled();
  });

  it('creates a new page when the old one was deleted', async () => {
    m.getReportPageId.mockResolvedValue('p9');
    m.getPageVersion.mockRejectedValue(new TracebindError('http_404', 'gone'));
    await expect(publishReportForProject('SHOP', NOW)).resolves.toEqual({ pageUrl: 'https://w/p1' });
    expect(m.setReportPageId).toHaveBeenCalledWith('SHOP', '2026-W51', 'p1');
  });

  it('creates when the update itself returns 404', async () => {
    m.getReportPageId.mockResolvedValue('p9');
    m.getPageVersion.mockResolvedValue(2);
    m.updatePage.mockRejectedValue(new TracebindError('http_404', 'gone'));
    await publishReportForProject('SHOP', NOW);
    expect(m.createPage).toHaveBeenCalled();
  });

  it('does not swallow other update errors', async () => {
    m.getReportPageId.mockResolvedValue('p9');
    m.getPageVersion.mockRejectedValue(new TracebindError('http_429', 'slow'));
    await expect(publishReportForProject('SHOP', NOW)).rejects.toMatchObject({ code: 'http_429' });
  });

  it('requires settings', async () => {
    m.getReportSettings.mockResolvedValue(undefined);
    await expect(publishReportForProject('SHOP', NOW)).rejects.toMatchObject({ userMessage: 'Set a Confluence space in Tracebind settings first.' });
  });

  it.each([['findSpaceId', 'http_404'], ['findSpaceId', 'space_not_found'], ['createPage', 'http_403']])('maps %s %s to a space error', async (fn, code) => {
    m[fn as 'findSpaceId'].mockRejectedValue(new TracebindError(code, 'x'));
    await expect(publishReportForProject('SHOP', NOW)).rejects.toMatchObject({
      userMessage: expect.stringContaining("Tracebind can't reach Confluence space ENG."),
    });
  });

  it('pages through all records', async () => {
    m.listByProject
      .mockResolvedValueOnce({ records: [record({})], nextCursor: 'c1' })
      .mockResolvedValueOnce({ records: [record({ shortHash: 'def5678' })] });
    await publishReportForProject('SHOP', NOW);
    // Two pages of open commits, plus one sweep for this week's waived and linked decisions.
    expect(m.listByProject).toHaveBeenCalledTimes(3);
    expect(m.createPage.mock.calls[0][0].storage).toContain('def5678');
  });
});

describe('publishWeeklyReport', () => {
  it('isolates per-project errors and skips projects without settings', async () => {
    const conn = (projectKey: string, slug: string) => ({ repo: { workspace: 'a', slug }, projectKey });
    m.listConnectedRepos.mockResolvedValue([conn('AAA', 'r1'), conn('AAA', 'r2'), conn('BBB', 'r3'), conn('CCC', 'r4')]);
    m.getReportSettings.mockImplementation(async (p: string) => (p === 'CCC' ? undefined : settings));
    m.createPage.mockRejectedValueOnce(new TracebindError('http_500', 'boom')).mockResolvedValue({ id: 'p2', url: 'u' });
    await expect(publishWeeklyReport()).resolves.toBeUndefined();
    expect(m.createPage).toHaveBeenCalledTimes(2);
    expect(m.setReportPageId).toHaveBeenCalledTimes(1);
    expect(m.setReportPageId.mock.calls[0][0]).toBe('BBB');
  });
});
