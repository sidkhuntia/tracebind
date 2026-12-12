import { createHmac, timingSafeEqual } from 'node:crypto';
import { webhookSecret } from '../shared/config';
import { TracebindError } from '../shared/errors';
import { log } from '../shared/log';
import type { RepoRef, ScanJob } from '../shared/types';
import { getProjectForRepo } from '../storage/settings';
import { enqueueScans } from './queue';

export interface WebhookRequest {
  body?: string;
  headers?: Record<string, string[]>;
  method?: string;
}

export interface WebhookResponse {
  statusCode: number;
  headers: { 'Content-Type': string[] };
  body: string;
}

// Used when a new branch has no `old` side, so a push does not rescan years of history.
const NEW_BRANCH_SINCE_DAYS = 90;

function respond(statusCode: number, body: string): WebhookResponse {
  return { statusCode, headers: { 'Content-Type': ['text/plain'] }, body };
}

function header(headers: Record<string, string[]> | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  const value = entry?.[1];
  return Array.isArray(value) ? value[0] : undefined;
}

function isValidSignature(secret: string, rawBody: string, signature: string | undefined): boolean {
  if (!signature) return false;
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`);
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function parseRepo(payload: Record<string, unknown>): RepoRef | undefined {
  const repository = asObject(payload.repository);
  if (!repository) return undefined;
  const fullName = asString(repository.full_name);
  if (fullName) {
    const [workspace, slug, ...rest] = fullName.split('/');
    if (workspace && slug && rest.length === 0) return { workspace, slug };
  }
  const workspace = asString(asObject(repository.workspace)?.slug);
  const slug = asString(repository.slug) ?? asString(repository.name);
  return workspace && slug ? { workspace, slug } : undefined;
}

function parseChange(change: unknown, repo: RepoRef): ScanJob | undefined {
  const next = asObject(asObject(change)?.new);
  if (!next || next.type !== 'branch') return undefined;
  const branch = asString(next.name);
  const include = asString(asObject(next.target)?.hash);
  if (!branch || !include) return undefined;
  const exclude = asString(asObject(asObject(asObject(change)?.old)?.target)?.hash);
  return exclude ? { repo, include, exclude, branch } : { repo, include, branch, sinceDays: NEW_BRANCH_SINCE_DAYS };
}

function parseJobs(payload: Record<string, unknown>, repo: RepoRef): ScanJob[] {
  const changes = asObject(payload.push)?.changes;
  if (!Array.isArray(changes)) return [];
  return changes.flatMap((change) => parseChange(change, repo) ?? []);
}

function parseBody(rawBody: string): Record<string, unknown> | undefined {
  try {
    return asObject(JSON.parse(rawBody));
  } catch {
    return undefined;
  }
}

async function processPush(rawBody: string): Promise<WebhookResponse> {
  const payload = parseBody(rawBody);
  const repo = payload && parseRepo(payload);
  if (!payload || !repo) return respond(400, 'Unrecognised push payload');
  if (!(await getProjectForRepo(repo))) return respond(202, 'Repo not connected');
  const jobs = parseJobs(payload, repo);
  await enqueueScans(jobs);
  log('webhook_queued', { jobs: jobs.length });
  return respond(202, `Queued ${jobs.length} scan(s)`);
}

export async function handleBitbucketWebhook(req: WebhookRequest): Promise<WebhookResponse> {
  try {
    const rawBody = req.body ?? '';
    if (!isValidSignature(webhookSecret(), rawBody, header(req.headers, 'x-hub-signature'))) {
      return respond(401, 'Invalid signature');
    }
    if (header(req.headers, 'x-event-key') !== 'repo:push') return respond(202, 'Event ignored');
    return await processPush(rawBody);
  } catch (err) {
    log('webhook_failed', { code: err instanceof TracebindError ? err.code : 'unknown' });
    return respond(500, err instanceof TracebindError ? err.userMessage : 'Webhook failed');
  }
}
