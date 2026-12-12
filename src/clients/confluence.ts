import api, { route } from '@forge/api';
import type { Route } from '@forge/api';
import { TracebindError } from '../shared/errors';
import { apiError } from './http';

const STATUS_FIXES: Record<number, string> = {
  401: 'Check the app has the read:space:confluence, read:page:confluence and write:page:confluence scopes, then run forge deploy and forge install --upgrade.',
  403: 'Check Confluence is installed for Tracebind (forge install --product confluence) and the app has the Confluence page scopes.',
  404: "Confluence wasn't found or doesn't have that page. Check Confluence is installed for Tracebind (forge install --product confluence).",
};

interface PageDto {
  id: string;
  version?: { number: number };
  _links?: { base?: string; webui?: string };
}

async function confluenceJson<T>(target: Route, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await api.asApp().requestConfluence(target, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!response.ok) throw apiError('Confluence', response.status, STATUS_FIXES[response.status]);
  return (await response.json()) as T;
}

const toPageResult = (page: PageDto): { id: string; url: string } => ({
  id: page.id,
  url: `${page._links?.base ?? ''}${page._links?.webui ?? ''}`,
});

export async function findSpaceId(spaceKey: string): Promise<string> {
  const result = await confluenceJson<{ results?: { id: string }[] }>(route`/wiki/api/v2/spaces?keys=${spaceKey}`);
  const id = result.results?.[0]?.id;
  if (!id) throw new TracebindError('space_not_found', `Space ${spaceKey} wasn't found. Check the key in Settings.`);
  return id;
}

export async function getPageVersion(pageId: string): Promise<number> {
  const page = await confluenceJson<PageDto>(route`/wiki/api/v2/pages/${pageId}`);
  return page.version?.number ?? 1;
}

export async function createPage(p: { spaceId: string; title: string; parentId?: string; storage: string }): Promise<{ id: string; url: string }> {
  const page = await confluenceJson<PageDto>(route`/wiki/api/v2/pages`, {
    method: 'POST',
    body: {
      spaceId: p.spaceId,
      status: 'current',
      title: p.title,
      ...(p.parentId ? { parentId: p.parentId } : {}),
      body: { representation: 'storage', value: p.storage },
    },
  });
  return toPageResult(page);
}

// `version` is the NEW version number: pass getPageVersion(id) + 1.
export async function updatePage(p: { id: string; version: number; title: string; storage: string }): Promise<{ id: string; url: string }> {
  const page = await confluenceJson<PageDto>(route`/wiki/api/v2/pages/${p.id}`, {
    method: 'PUT',
    body: {
      id: p.id,
      status: 'current',
      title: p.title,
      body: { representation: 'storage', value: p.storage },
      version: { number: p.version },
    },
  });
  return toPageResult(page);
}
