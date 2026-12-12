import { getMainBranch } from '../clients/bitbucket';
import { log } from '../shared/log';
import type { RepoRef, ScanJob } from '../shared/types';
import { getScanState, listConnectedRepos, setScanState } from '../storage/settings';
import { toUserMessage } from '../shared/errors';
import { enqueueScans } from './queue';

const FIRST_SCAN_DAYS = 90;

async function buildJob(repo: RepoRef): Promise<ScanJob | undefined> {
  const state = await getScanState(repo);
  try {
    const include = await getMainBranch(repo);
    return state.lastHash ? { repo, include, exclude: state.lastHash } : { repo, include, sinceDays: FIRST_SCAN_DAYS };
  } catch (err) {
    await setScanState(repo, { ...state, lastError: toUserMessage(err) });
    log('backfill_repo_failed');
    return undefined;
  }
}

export async function backfillRepos(repos: RepoRef[]): Promise<number> {
  const jobs: ScanJob[] = [];
  for (const repo of repos) {
    const job = await buildJob(repo);
    if (job) jobs.push(job);
  }
  return enqueueScans(jobs);
}

export async function runBackfill(): Promise<number> {
  const connections = await listConnectedRepos();
  const queued = await backfillRepos(connections.map((c) => c.repo));
  log('backfill_queued', { repos: connections.length, queued });
  return queued;
}
