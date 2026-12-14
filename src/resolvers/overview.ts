import { hasProjectAdmin } from '../clients/jira';
import { listByProject } from '../storage/commits';
import { getReportSettings, getScanState, listConnectedRepos } from '../storage/settings';
import type { CommitRecord } from '../shared/types';
import { agentOf } from './commits';
import { projectKeyFrom, type ResolverRequest } from './context';
import { READY_TO_LINK_CONFIDENCE, type Overview, type RepoStatus, type ScanProgress } from './types';

const COUNT_PAGE_SIZE = 100;
const MAX_COUNT_PAGES = 20;
/** The counting sweep reads at most this many relevant records, then reports countsCapped. */
export const COUNT_RECORD_CAP = 500;
/** A scan that claims to be running for longer than this probably crashed; show it as idle. */
const STALE_SCAN_MS = 30 * 60 * 1000;

const isUntracked = (r: CommitRecord): boolean => r.status !== 'linked' && r.resolution === 'open';
const hadSuggestions = (r: CommitRecord): boolean => r.resolution === 'linked' && (r.suggestions?.items.length ?? 0) > 0;

type Tally = Pick<Overview, 'counts' | 'accuracy' | 'countsCapped'>;

async function tally(projectKey: string): Promise<Tally> {
  const counts: Overview['counts'] = { untracked: 0, mistyped: 0, nokey: 0, aiAuthored: 0, readyToLink: 0 };
  const accuracy: Overview['accuracy'] = { decided: 0, topMatch: 0 };
  let seen = 0;
  let capped = false;
  let cursor: string | undefined;
  // One sweep serves both the open-commit counts and the "did reviewers pick our top suggestion" accuracy.
  const relevant = (r: CommitRecord) => isUntracked(r) || hadSuggestions(r);
  for (let i = 0; i < MAX_COUNT_PAGES && !capped; i += 1) {
    const page = await listByProject(projectKey, relevant, cursor, COUNT_PAGE_SIZE);
    for (const record of page.records) {
      if (seen >= COUNT_RECORD_CAP) {
        capped = true;
        break;
      }
      seen += 1;
      if (isUntracked(record)) {
        counts.untracked += 1;
        if (record.status === 'mistyped') counts.mistyped += 1;
        if (record.status === 'nokey') counts.nokey += 1;
        if (agentOf(record)) counts.aiAuthored += 1;
        if ((record.suggestions?.items[0]?.confidence ?? -1) >= READY_TO_LINK_CONFIDENCE) counts.readyToLink += 1;
      } else {
        accuracy.decided += 1;
        if (record.resolvedIssueKey && record.resolvedIssueKey === record.suggestions?.items[0]?.issueKey) accuracy.topMatch += 1;
      }
    }
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  // Pages ran out before the sweep finished: the numbers are lower bounds.
  return { counts, accuracy, countsCapped: capped || Boolean(cursor) };
}

export function scanProgress(state: Awaited<ReturnType<typeof getScanState>>, now: number = Date.now()): ScanProgress {
  const started = state.startedAt ? Date.parse(state.startedAt) : NaN;
  const stale = Number.isFinite(started) && now - started > STALE_SCAN_MS;
  const progress: ScanProgress = { running: Boolean(state.running) && !stale, processed: state.processed ?? 0 };
  if (state.startedAt) progress.startedAt = state.startedAt;
  if (state.finishedAt) progress.finishedAt = state.finishedAt;
  return progress;
}

async function loadRepos(projectKey: string): Promise<RepoStatus[]> {
  const connections = await listConnectedRepos(projectKey);
  return Promise.all(
    connections.map(async (c) => {
      const state = await getScanState(c.repo);
      return { ...c.repo, connectedAt: c.connectedAt, lastScanAt: state.lastScanAt, lastError: state.lastError, scan: scanProgress(state) };
    }),
  );
}

function latestScan(repos: RepoStatus[]): string | undefined {
  const times = repos.map((r) => r.lastScanAt).filter((t): t is string => Boolean(t));
  return times.sort().at(-1);
}

export async function getOverview(req: ResolverRequest): Promise<Overview> {
  const projectKey = projectKeyFrom(req);
  const [repos, totals, isAdmin, report] = await Promise.all([
    loadRepos(projectKey),
    tally(projectKey),
    hasProjectAdmin(projectKey).catch(() => false),
    getReportSettings(projectKey),
  ]);
  return { projectKey, repos, ...totals, lastScanAt: latestScan(repos), reportSpaceKey: report?.spaceKey, isAdmin };
}
