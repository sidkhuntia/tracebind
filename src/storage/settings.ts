import { WhereConditions, kvs } from '@forge/kvs';
import { TracebindError } from '../shared/errors';
import type { RepoRef } from '../shared/types';
import { repoKey, reportKey, reportPageKey, scanKey } from './keys';

const REPO_PREFIX = 'repo:';
const KVS_PAGE_SIZE = 100;
const MAX_PAGES = 20;

export interface RepoConnection { repo: RepoRef; projectKey: string; connectedBy: string; connectedAt: string }
export interface ScanState {
  lastHash?: string;
  lastScanAt?: string;
  lastError?: string;
  /** True from the moment a scan job starts until it finishes or fails. */
  running?: boolean;
  /** Commits examined by the current (or most recent) scan job. */
  processed?: number;
  startedAt?: string;
  finishedAt?: string;
}
export interface ReportSettings { spaceKey: string; spaceId: string; parentPageId?: string }

type StoredConnection = Omit<RepoConnection, 'repo'>;

export async function getProjectForRepo(repo: RepoRef): Promise<string | undefined> {
  const stored = await kvs.get<StoredConnection>(repoKey(repo.workspace, repo.slug));
  return stored?.projectKey;
}

export async function connectRepo(repo: RepoRef, projectKey: string, accountId: string): Promise<void> {
  const existing = await getProjectForRepo(repo);
  if (existing && existing !== projectKey) {
    throw new TracebindError('repo_conflict', `${repo.workspace}/${repo.slug} is already connected to ${existing}.`);
  }
  if (existing) return;
  const connection: StoredConnection = { projectKey, connectedBy: accountId, connectedAt: new Date().toISOString() };
  await kvs.set(repoKey(repo.workspace, repo.slug), connection);
}

export async function disconnectRepo(repo: RepoRef): Promise<void> {
  await kvs.delete(repoKey(repo.workspace, repo.slug));
}

function parseRepoKey(key: string): RepoRef | undefined {
  const [, workspace, slug] = key.split(':');
  return workspace && slug ? { workspace, slug } : undefined;
}

export async function listConnectedRepos(projectKey?: string): Promise<RepoConnection[]> {
  const connections: RepoConnection[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGES; i += 1) {
    let query = kvs.query().where('key', WhereConditions.beginsWith(REPO_PREFIX)).limit(KVS_PAGE_SIZE);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany<StoredConnection>();
    for (const entry of page.results) {
      const repo = parseRepoKey(entry.key);
      if (repo && (!projectKey || entry.value.projectKey === projectKey)) connections.push({ repo, ...entry.value });
    }
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  return connections;
}

export async function getScanState(repo: RepoRef): Promise<ScanState> {
  return (await kvs.get<ScanState>(scanKey(repo.workspace, repo.slug))) ?? {};
}

// Replaces the whole state; callers that want to keep lastHash should spread getScanState() first.
export async function setScanState(repo: RepoRef, s: ScanState): Promise<void> {
  await kvs.set(scanKey(repo.workspace, repo.slug), s);
}

export function getReportSettings(projectKey: string): Promise<ReportSettings | undefined> {
  return kvs.get<ReportSettings>(reportKey(projectKey));
}

export async function setReportSettings(projectKey: string, s: ReportSettings): Promise<void> {
  await kvs.set(reportKey(projectKey), s);
}

export async function getReportPageId(projectKey: string, isoWeek: string): Promise<string | undefined> {
  const stored = await kvs.get<{ pageId: string }>(reportPageKey(projectKey, isoWeek));
  return stored?.pageId;
}

export async function setReportPageId(projectKey: string, isoWeek: string, pageId: string): Promise<void> {
  await kvs.set(reportPageKey(projectKey, isoWeek), { pageId });
}
