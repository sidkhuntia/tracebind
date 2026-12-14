import { InvocationError, InvocationErrorCode, type AsyncEvent } from '@forge/events';
import { TracebindError, toUserMessage } from '../shared/errors';
import { log } from '../shared/log';
import type { RepoRef, ScanJob } from '../shared/types';
import { getScanState, setScanState } from '../storage/settings';
import { scanRange } from './scan-range';

const RETRY_AFTER_SECONDS = 60;
const MAX_RETRIES = 3;

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function parseRepo(value: unknown): RepoRef | undefined {
  const obj = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const workspace = asString(obj.workspace);
  const slug = asString(obj.slug);
  return workspace && slug ? { workspace, slug } : undefined;
}

export function parseScanJob(body: unknown): ScanJob | undefined {
  const obj = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const repo = parseRepo(obj.repo);
  const include = asString(obj.include);
  if (!repo || !include) return undefined;
  const job: ScanJob = { repo, include };
  const exclude = asString(obj.exclude);
  const branch = asString(obj.branch);
  if (exclude) job.exclude = exclude;
  if (branch) job.branch = branch;
  if (typeof obj.sinceDays === 'number' && obj.sinceDays > 0) job.sinceDays = obj.sinceDays;
  return job;
}

// Lets the UI show "scanning..." while the job runs. A failure here must never block the scan itself.
async function markRunning(repo: RepoRef): Promise<void> {
  try {
    const previous = await getScanState(repo);
    await setScanState(repo, { ...previous, running: true, processed: 0, startedAt: new Date().toISOString() });
  } catch {
    log('scan_progress_not_recorded');
  }
}

async function recordError(repo: RepoRef, err: unknown): Promise<void> {
  try {
    const previous = await getScanState(repo);
    await setScanState(repo, { ...previous, running: false, finishedAt: new Date().toISOString(), lastError: toUserMessage(err) });
  } catch {
    log('scan_error_not_recorded');
  }
}

function shouldRetry(err: unknown, retryCount: number): boolean {
  if (retryCount >= MAX_RETRIES) return false;
  // Config and permission problems (4xx) will not fix themselves; rate limits and unknown faults may.
  return !(err instanceof TracebindError) || err.code === 'http_429' || /^http_5[0-9]{2}$/.test(err.code);
}

export async function scanWorker(event: AsyncEvent): Promise<InvocationError | void> {
  const job = parseScanJob(event.body);
  if (!job) {
    log('scan_job_invalid');
    return;
  }
  await markRunning(job.repo);
  try {
    await scanRange(job);
  } catch (err) {
    log('scan_failed', { code: err instanceof TracebindError ? err.code : 'unknown' });
    await recordError(job.repo, err);
    if (shouldRetry(err, event.retryContext?.retryCount ?? 0)) {
      return new InvocationError({
        retryAfter: RETRY_AFTER_SECONDS,
        retryReason:
          err instanceof TracebindError && err.code === 'http_429'
            ? InvocationErrorCode.FUNCTION_UPSTREAM_RATE_LIMITED
            : InvocationErrorCode.FUNCTION_RETRY_REQUEST,
      });
    }
  }
}
