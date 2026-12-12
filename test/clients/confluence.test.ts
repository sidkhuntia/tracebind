import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@forge/api', async () => (await import('./fake-api')).forgeApiModule);

import { createPage, findSpaceId, getPageVersion, updatePage } from '../../src/clients/confluence';
import { jsonResponse, requestConfluence } from './fake-api';

beforeEach(() => requestConfluence.mockReset());

describe('confluence client', () => {
  it('finds a space id and explains a missing space', async () => {
    requestConfluence.mockResolvedValueOnce(jsonResponse({ results: [{ id: '123' }] }));
    expect(await findSpaceId('ENG')).toBe('123');
    requestConfluence.mockResolvedValueOnce(jsonResponse({ results: [] }));
    await expect(findSpaceId('NOPE')).rejects.toMatchObject({ userMessage: "Space NOPE wasn't found. Check the key in Settings." });
  });

  it('reads the page version', async () => {
    requestConfluence.mockResolvedValueOnce(jsonResponse({ id: '9', version: { number: 4 } }));
    expect(await getPageVersion('9')).toBe(4);
  });

  it('creates and updates pages with storage bodies', async () => {
    const page = { id: '9', _links: { base: 'https://x.atlassian.net/wiki', webui: '/spaces/ENG/pages/9' } };
    requestConfluence.mockResolvedValue(jsonResponse(page));
    expect(await createPage({ spaceId: '1', title: 'T', storage: '<p>x</p>' })).toEqual({ id: '9', url: 'https://x.atlassian.net/wiki/spaces/ENG/pages/9' });
    expect(JSON.parse(requestConfluence.mock.calls[0][1].body).body).toEqual({ representation: 'storage', value: '<p>x</p>' });
    await updatePage({ id: '9', version: 5, title: 'T', storage: '<p>y</p>' });
    expect(requestConfluence.mock.calls[1][1].method).toBe('PUT');
    expect(JSON.parse(requestConfluence.mock.calls[1][1].body).version).toEqual({ number: 5 });
  });

  it('points at the Confluence install on a 404', async () => {
    requestConfluence.mockResolvedValueOnce(jsonResponse({}, 404));
    await expect(getPageVersion('9')).rejects.toMatchObject({ userMessage: expect.stringContaining('forge install --product confluence') });
  });
});
