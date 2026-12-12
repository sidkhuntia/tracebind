import { writeFileSync } from 'node:fs';
import { fail, loadSeedEnv, requireEnv } from './lib/env';
import { ISSUES, type KeyMap, type SeedIssue } from './seed-data';

const PROJECT = 'SHOP';
const MAP_FILE = 'scripts/.seed-map.json';

interface Api {
  base: string;
  headers: Record<string, string>;
}

interface IssueType {
  id: string;
  name: string;
}

export function adf(text: string): unknown {
  return {
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

function siteHost(site: string): string {
  return site.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}

async function call<T>(api: Api, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${api.base}${path}`, {
    ...init,
    headers: { ...api.headers, ...(init.headers as Record<string, string> | undefined) },
  });
  if (!res.ok) {
    const hint =
      res.status === 401 || res.status === 403
        ? ' Check JIRA_EMAIL, and that JIRA_TOKEN is a scoped token with read:jira-work and write:jira-work and has not expired.'
        : '';
    throw new Error(`Jira ${init.method ?? 'GET'} ${path} failed with ${res.status}.${hint}`);
  }
  return (await res.json()) as T;
}

async function connect(): Promise<Api> {
  loadSeedEnv();
  const host = siteHost(requireEnv('JIRA_SITE', 'Set it to your site, for example sidkhuntia.atlassian.net.'));
  const email = requireEnv('JIRA_EMAIL', 'Use the email of your Atlassian account.');
  const token = requireEnv('JIRA_TOKEN', 'Create a scoped API token with read:jira-work and write:jira-work.');
  const tenant = await fetch(`https://${host}/_edge/tenant_info`);
  if (!tenant.ok) throw new Error(`Could not resolve the cloud id for ${host} (${tenant.status}). Check JIRA_SITE.`);
  const { cloudId } = (await tenant.json()) as { cloudId: string };
  return {
    base: `https://api.atlassian.com/ex/jira/${cloudId}`,
    headers: {
      Authorization: `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  };
}

interface SearchPage {
  issues: { key: string; fields: { summary: string } }[];
  nextPageToken?: string;
}

async function existingBySummary(api: Api): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  let nextPageToken: string | undefined;
  do {
    const page: SearchPage = await call(api, '/rest/api/3/search/jql', {
      method: 'POST',
      body: JSON.stringify({
        jql: `project = ${PROJECT}`,
        fields: ['summary'],
        maxResults: 100,
        ...(nextPageToken ? { nextPageToken } : {}),
      }),
    });
    for (const i of page.issues) found.set(i.fields.summary, i.key);
    nextPageToken = page.nextPageToken;
  } while (nextPageToken);
  return found;
}

async function taskTypeId(api: Api): Promise<string> {
  const meta = await call<{ issueTypes?: IssueType[]; values?: IssueType[] }>(
    api,
    `/rest/api/3/issue/createmeta/${PROJECT}/issuetypes`,
  );
  const task = (meta.issueTypes ?? meta.values ?? []).find((t) => t.name === 'Task');
  if (!task) throw new Error(`Project ${PROJECT} has no "Task" issue type. Enable it in project settings.`);
  return task.id;
}

async function createIssue(api: Api, typeId: string, issue: SeedIssue): Promise<string> {
  const created = await call<{ key: string }>(api, '/rest/api/3/issue', {
    method: 'POST',
    body: JSON.stringify({
      fields: {
        project: { key: PROJECT },
        issuetype: { id: typeId },
        summary: issue.summary,
        description: adf(issue.description),
        labels: issue.labels,
      },
    }),
  });
  return created.key;
}

function dryRun(): void {
  console.log(`Would search ${PROJECT} for existing summaries, then create any missing of ${ISSUES.length} Task issues:`);
  for (const i of ISSUES) console.log(`  ${i.index}. ${i.summary} [${i.labels.join(', ')}]`);
  console.log(`Would write ${MAP_FILE}. No network calls made.`);
}

async function seed(): Promise<void> {
  const api = await connect();
  const existing = await existingBySummary(api);
  const missing = ISSUES.filter((i) => !existing.has(i.summary));
  const typeId = missing.length > 0 ? await taskTypeId(api) : '';
  const map: KeyMap = {};
  for (const issue of ISSUES) {
    const key = existing.get(issue.summary) ?? (await createIssue(api, typeId, issue));
    map[issue.index] = key;
    console.log(`${existing.has(issue.summary) ? 'exists' : 'created'} ${key} ${issue.summary}`);
  }
  writeFileSync(MAP_FILE, `${JSON.stringify(map, null, 2)}\n`);
  console.log(`Wrote ${MAP_FILE}`);
}

const run = process.argv.includes('--dry-run') ? Promise.resolve(dryRun()) : seed();
run.catch(fail);
