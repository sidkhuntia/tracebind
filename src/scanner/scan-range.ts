import { bulkFetchIssues, listProjectKeys } from '../clients/jira';
import { getDiffstat, listCommits } from '../clients/bitbucket';
import { saveCommit } from '../storage/commits';
import { getProjectForRepo, getScanState, setScanState } from '../storage/settings';
import { TracebindError } from '../shared/errors';
import { log } from '../shared/log';
import type { BbCommit, CommitRecord, ScanJob } from '../shared/types';
import { classifyCommit, collectLookupKeys, type Classification, type ClassifyInput } from './classify';

export interface ScanSummary {
  scanned: number;
  linked: number;
  mistyped: number;
  nokey: number;
  skipped: number;
}

const DIFFSTAT_BATCH = 5;

function toInput(commit: BbCommit, job: ScanJob): ClassifyInput {
  return { message: commit.message, branch: job.branch, parents: commit.parents };
}

async function filesFor(job: ScanJob, hash: string): Promise<string[]> {
  try {
    return await getDiffstat(job.repo, hash);
  } catch (err) {
    // A missing diffstat only weakens ranking; it must not fail the whole scan.
    log('diffstat_failed', { code: err instanceof TracebindError ? err.code : 'unknown' });
    return [];
  }
}

function buildRecord(
  projectKey: string,
  job: ScanJob,
  commit: BbCommit,
  cls: Classification,
  files: string[],
): CommitRecord {
  return {
    projectKey,
    repo: job.repo,
    hash: commit.hash,
    shortHash: commit.hash.slice(0, 7),
    message: commit.message,
    authorName: commit.authorName,
    date: commit.date,
    url: commit.url,
    branch: job.branch,
    files,
    status: cls.status,
    validKeys: cls.validKeys,
    badKeys: cls.badKeys,
    keyHint: cls.keyHint,
    resolution: 'open',
    scannedAt: new Date().toISOString(),
  };
}

async function inBatches<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn));
  }
}

async function recordSuccess(job: ScanJob, newestHash: string | undefined): Promise<void> {
  const previous = await getScanState(job.repo);
  // Only unbranched jobs (backfill, scan now) walk the main branch, so only they may move the cursor.
  const lastHash = !job.branch && newestHash ? newestHash : previous.lastHash;
  await setScanState(job.repo, { lastHash, lastScanAt: new Date().toISOString() });
}

export async function scanRange(job: ScanJob): Promise<ScanSummary> {
  const projectKey = await getProjectForRepo(job.repo);
  if (!projectKey) {
    throw new TracebindError(
      'repo_not_connected',
      `${job.repo.workspace}/${job.repo.slug} is not connected to a Jira project. Connect it in Tracebind settings.`,
    );
  }
  const commits = await listCommits(job.repo, {
    include: job.include,
    exclude: job.exclude,
    sinceDays: job.sinceDays,
  });
  const summary: ScanSummary = { scanned: commits.length, linked: 0, mistyped: 0, nokey: 0, skipped: 0 };
  if (commits.length === 0) {
    await recordSuccess(job, undefined);
    return summary;
  }

  const projectKeys = await listProjectKeys();
  const lookupKeys = collectLookupKeys(commits.map((c) => toInput(c, job)), projectKeys);
  const issues = lookupKeys.length > 0 ? await bulkFetchIssues(lookupKeys) : { found: new Map(), missing: [] };

  await inBatches(commits, DIFFSTAT_BATCH, async (commit) => {
    const cls = classifyCommit(toInput(commit, job), projectKeys, issues);
    if ('skip' in cls) {
      summary.skipped++;
      return;
    }
    summary[cls.status]++;
    const files = cls.status === 'linked' ? [] : await filesFor(job, commit.hash);
    await saveCommit(buildRecord(projectKey, job, commit, cls, files));
  });

  await recordSuccess(job, commits[0].hash);
  log('scan_done', { ...summary });
  return summary;
}
