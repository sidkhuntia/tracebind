import api, { route } from '@forge/api';
import type { APIResponse, Route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { TracebindError } from '../shared/errors';
import { PROJECT_KEYS_CACHE_KEY } from '../storage/keys';
import { apiError } from './http';

export type Actor = 'app' | 'user';
export interface IssueSummary { key: string; summary: string; status: string }
export interface CandidateIssue { key: string; summary: string; labels: string[]; components: string[]; issueType: string; updated: string }
export interface IssueTypeMeta { id: string; name: string; subtask: boolean }
export interface RemoteLinkBody {
  globalId: string;
  relationship: string;
  application: { type: string; name: string };
  object: { url: string; title: string; summary?: string };
}

const PROJECT_KEYS_TTL_MS = 60 * 60 * 1000;
const BULKFETCH_CHUNK = 100;
const SEARCH_PAGE_SIZE = 100;
const MAX_PAGES = 50;

const STATUS_FIXES: Record<number, string> = {
  401: 'Check the app has the read:jira-work and write:jira-work scopes, then run forge deploy and forge install --upgrade.',
  403: 'Check you have permission in this Jira project, and that the app has the read:jira-work and write:jira-work scopes.',
  404: 'The project, issue or issue type was not found, or you cannot see it.',
};

interface JiraRequest { method?: string; body?: unknown }
interface Page { startAt?: number; total?: number; isLast?: boolean }

async function jiraRequest(as: Actor, target: Route, init: JiraRequest = {}): Promise<APIResponse> {
  const client = as === 'app' ? api.asApp() : api.asUser();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await client.requestJira(target, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!response.ok) throw apiError('Jira', response.status, STATUS_FIXES[response.status]);
  return response;
}

async function jiraJson<T>(as: Actor, target: Route, init: JiraRequest = {}): Promise<T> {
  const response = await jiraRequest(as, target, init);
  return (await response.json()) as T;
}

// Reads every page of a startAt/total style endpoint. `pick` pulls the items out of one page.
async function fetchAllPages<T, P extends Page>(as: Actor, routeFor: (startAt: number) => Route, pick: (page: P) => T[]): Promise<T[]> {
  const items: T[] = [];
  let startAt = 0;
  for (let i = 0; i < MAX_PAGES; i += 1) {
    const page = await jiraJson<P>(as, routeFor(startAt));
    const batch = pick(page);
    items.push(...batch);
    startAt += batch.length;
    if (batch.length === 0 || page.isLast === true || (page.total !== undefined && startAt >= page.total)) break;
  }
  return items;
}

interface ProjectCache { keys: string[]; at: number }

export async function listProjectKeys(): Promise<string[]> {
  const cached = await kvs.get<ProjectCache>(PROJECT_KEYS_CACHE_KEY);
  if (cached && Date.now() - cached.at < PROJECT_KEYS_TTL_MS) return cached.keys;
  const projects = await fetchAllPages<{ key: string }, Page & { values?: { key: string }[] }>(
    'app',
    (startAt) => route`/rest/api/3/project/search?startAt=${startAt}&maxResults=50`,
    (page) => page.values ?? [],
  );
  const keys = projects.map((project) => project.key);
  await kvs.set<ProjectCache>(PROJECT_KEYS_CACHE_KEY, { keys, at: Date.now() });
  return keys;
}

interface IssueDto {
  key: string;
  fields?: {
    summary?: string;
    status?: { name?: string };
    labels?: string[];
    components?: { name: string }[];
    issuetype?: { name?: string };
    updated?: string;
  };
}

const toSummary = (issue: IssueDto): IssueSummary => ({
  key: issue.key,
  summary: issue.fields?.summary ?? '',
  status: issue.fields?.status?.name ?? '',
});

export async function bulkFetchIssues(keys: string[]): Promise<{ found: Map<string, IssueSummary>; missing: string[] }> {
  const unique = [...new Set(keys)];
  const found = new Map<string, IssueSummary>();
  for (let i = 0; i < unique.length; i += BULKFETCH_CHUNK) {
    const chunk = unique.slice(i, i + BULKFETCH_CHUNK);
    const result = await jiraJson<{ issues?: IssueDto[] }>('app', route`/rest/api/3/issue/bulkfetch`, {
      method: 'POST',
      body: { issueIdsOrKeys: chunk, fields: ['summary', 'status'] },
    });
    for (const issue of result.issues ?? []) found.set(issue.key, toSummary(issue));
  }
  const missing = unique.filter((key) => !found.has(key.toUpperCase()) && !found.has(key));
  return { found, missing };
}

const PROJECT_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

export async function searchOpenIssues(projectKey: string, max: number = SEARCH_PAGE_SIZE): Promise<CandidateIssue[]> {
  if (!PROJECT_KEY_PATTERN.test(projectKey)) {
    throw new TracebindError('invalid_project_key', `"${projectKey}" is not a valid Jira project key.`);
  }
  const jql = `project = "${projectKey}" AND statusCategory != Done ORDER BY updated DESC`;
  const issues: CandidateIssue[] = [];
  let nextPageToken: string | undefined;
  while (issues.length < max) {
    const page: { issues?: IssueDto[]; nextPageToken?: string } = await jiraJson('app', route`/rest/api/3/search/jql`, {
      method: 'POST',
      body: {
        jql,
        fields: ['summary', 'labels', 'components', 'issuetype', 'updated'],
        maxResults: Math.min(SEARCH_PAGE_SIZE, max - issues.length),
        ...(nextPageToken ? { nextPageToken } : {}),
      },
    });
    issues.push(...(page.issues ?? []).map(toCandidate));
    nextPageToken = page.nextPageToken;
    if (!nextPageToken) break;
  }
  return issues.slice(0, max);
}

const toCandidate = (issue: IssueDto): CandidateIssue => ({
  key: issue.key,
  summary: issue.fields?.summary ?? '',
  labels: issue.fields?.labels ?? [],
  components: (issue.fields?.components ?? []).map((component) => component.name),
  issueType: issue.fields?.issuetype?.name ?? '',
  updated: issue.fields?.updated ?? '',
});

export async function getIssue(issueKey: string, as: Actor): Promise<IssueSummary> {
  const issue = await jiraJson<IssueDto>(as, route`/rest/api/3/issue/${issueKey}?fields=summary,status`);
  return toSummary(issue);
}

export async function getCreateMetaTypes(projectKey: string, as: Actor): Promise<IssueTypeMeta[]> {
  const types = await fetchAllPages<{ id: string; name: string; subtask?: boolean }, Page & { issueTypes?: { id: string; name: string; subtask?: boolean }[]; values?: { id: string; name: string; subtask?: boolean }[] }>(
    as,
    (startAt) => route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes?startAt=${startAt}&maxResults=50`,
    (page) => page.issueTypes ?? page.values ?? [],
  );
  return types.map((type) => ({ id: type.id, name: type.name, subtask: type.subtask === true }));
}

export function getCreateMetaFields(projectKey: string, issueTypeId: string, as: Actor): Promise<unknown[]> {
  return fetchAllPages<unknown, Page & { fields?: unknown[]; values?: unknown[] }>(
    as,
    (startAt) => route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes/${issueTypeId}?startAt=${startAt}&maxResults=50`,
    (page) => page.fields ?? page.values ?? [],
  );
}

export async function createIssue(fields: Record<string, unknown>, as: Actor): Promise<{ key: string }> {
  const created = await jiraJson<{ key: string }>(as, route`/rest/api/3/issue`, { method: 'POST', body: { fields } });
  return { key: created.key };
}

export async function createRemoteLink(issueKey: string, body: RemoteLinkBody, as: Actor): Promise<void> {
  await jiraRequest(as, route`/rest/api/3/issue/${issueKey}/remotelink`, { method: 'POST', body });
}

// Rovo accepts a project key in chat. Check the caller's access before
// reading project data from Forge storage, which has no per-user permissions.
export async function canBrowseProject(projectKey: string): Promise<boolean> {
  const result = await jiraJson<{ permissions?: { BROWSE_PROJECTS?: { havePermission?: boolean } } }>(
    'user',
    route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=BROWSE_PROJECTS`,
  );
  return result.permissions?.BROWSE_PROJECTS?.havePermission === true;
}

export async function hasProjectAdmin(projectKey: string): Promise<boolean> {
  const result = await jiraJson<{ permissions?: { ADMINISTER_PROJECTS?: { havePermission?: boolean } } }>(
    'user',
    route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=ADMINISTER_PROJECTS`,
  );
  return result.permissions?.ADMINISTER_PROJECTS?.havePermission === true;
}
