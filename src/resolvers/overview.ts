import { hasProjectAdmin } from '../clients/jira';
import { listByProject } from '../storage/commits';
import { getReportSettings, getScanState, listConnectedRepos } from '../storage/settings';
import type { CommitRecord, CommitStatus } from '../shared/types';
import { projectKeyFrom, type ResolverRequest } from './context';
import type { Overview, RepoStatus } from './types';

const COUNT_PAGE_SIZE = 100;
const MAX_COUNT_PAGES = 20;

async function countOpenByStatus(projectKey: string): Promise<Overview['counts']> {
  const counts: Overview['counts'] = {};
  const isOpen = (r: CommitRecord) => r.resolution === 'open';
  let cursor: string | undefined;
  for (let i = 0; i < MAX_COUNT_PAGES; i += 1) {
    const page = await listByProject(projectKey, isOpen, cursor, COUNT_PAGE_SIZE);
    for (const record of page.records) {
      const status: CommitStatus = record.status;
      counts[status] = (counts[status] ?? 0) + 1;
    }
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  return counts;
}

async function loadRepos(projectKey: string): Promise<RepoStatus[]> {
  const connections = await listConnectedRepos(projectKey);
  return Promise.all(
    connections.map(async (c) => {
      const state = await getScanState(c.repo);
      return { ...c.repo, connectedAt: c.connectedAt, lastScanAt: state.lastScanAt, lastError: state.lastError };
    }),
  );
}

function latestScan(repos: RepoStatus[]): string | undefined {
  const times = repos.map((r) => r.lastScanAt).filter((t): t is string => Boolean(t));
  return times.sort().at(-1);
}

export async function getOverview(req: ResolverRequest): Promise<Overview> {
  const projectKey = projectKeyFrom(req);
  const [repos, counts, isAdmin, report] = await Promise.all([
    loadRepos(projectKey),
    countOpenByStatus(projectKey),
    hasProjectAdmin(projectKey).catch(() => false),
    getReportSettings(projectKey),
  ]);
  return { projectKey, repos, counts, lastScanAt: latestScan(repos), reportSpaceKey: report?.spaceKey, isAdmin };
}
