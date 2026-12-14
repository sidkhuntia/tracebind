import { linkCommitToIssue } from '../linking/remote-link';
import { TracebindError, toUserMessage } from '../shared/errors';
import { log } from '../shared/log';
import type { CommitRecord } from '../shared/types';
import { listByProject } from '../storage/commits';
import { accountIdFrom, projectKeyFrom, type ResolverRequest } from './context';
import { agentOf } from './commits';
import { loadProjectCommit } from './own-commit';
import {
  READY_TO_LINK_CONFIDENCE,
  type BulkLinkInput,
  type BulkLinkResponse,
  type BulkLinkResult,
  type MatchCandidate,
  type MatchCandidatesInput,
} from './types';

export const BULK_LINK_MAX = 25;
export const MATCH_LIST_MAX = 50;
const MIN_CONFIDENCE_FLOOR = 50;
const MATCH_PAGE_SIZE = 100;
const MATCH_MAX_CALLS = 5;

interface ParsedItem { id: string; issueKey: string }

function parseItems(raw: unknown): ParsedItem[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > BULK_LINK_MAX) {
    throw new TracebindError('invalid_items', `Choose between 1 and ${BULK_LINK_MAX} commits to link at once.`);
  }
  return raw.map((item) => {
    const { id, issueKey } = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
    if (typeof id !== 'string' || typeof issueKey !== 'string' || !id || !issueKey.trim()) {
      throw new TracebindError('invalid_items', 'Each commit needs an id and an issue key. Reload the page and try again.');
    }
    return { id, issueKey };
  });
}

async function linkOne(req: ResolverRequest, accountId: string, item: ParsedItem): Promise<BulkLinkResult> {
  try {
    const record = await loadProjectCommit(req, item.id);
    // The page may be stale: never overwrite a decision somebody already made.
    if (record.resolution !== 'open') {
      throw new TracebindError('not_open', 'That commit is already resolved or waived.');
    }
    const { issueKey } = await linkCommitToIssue(record, item.issueKey, accountId);
    return { id: item.id, ok: true, issueKey };
  } catch (err) {
    log('bulk_link_item_failed', { code: err instanceof TracebindError ? err.code : 'unexpected' });
    return { id: item.id, ok: false, error: toUserMessage(err) };
  }
}

/** Links up to 25 commits, one after another. One failure never stops the rest. */
export async function bulkLink(req: ResolverRequest<BulkLinkInput>): Promise<BulkLinkResponse> {
  projectKeyFrom(req);
  const accountId = accountIdFrom(req);
  const items = parseItems(req.payload?.items);
  const results: BulkLinkResult[] = [];
  // Sequential on purpose: keeps Jira write traffic gentle and the results in request order.
  for (const item of items) results.push(await linkOne(req, accountId, item));
  log('bulk_link_done', { requested: items.length, linked: results.filter((r) => r.ok).length });
  return { results };
}

function parseMinConfidence(raw: unknown): number {
  const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : READY_TO_LINK_CONFIDENCE;
  return Math.min(100, Math.max(MIN_CONFIDENCE_FLOOR, value));
}

const topOf = (r: CommitRecord) => r.suggestions?.items[0];

function toCandidate(record: CommitRecord): MatchCandidate | undefined {
  const top = topOf(record);
  if (!top || !record.suggestions) return undefined;
  const candidate: MatchCandidate = {
    id: `${record.repo.workspace}:${record.repo.slug}:${record.hash}`,
    shortHash: record.shortHash,
    firstLine: record.message.split('\n')[0].trim(),
    authorName: record.authorName,
    issueKey: top.issueKey,
    summary: top.summary,
    confidence: top.confidence,
    reason: top.reason,
    source: record.suggestions.source,
  };
  const agent = agentOf(record);
  if (agent) candidate.agent = agent;
  return candidate;
}

/** Open untracked commits whose cached top suggestion is confident enough to link in bulk, newest first. */
export async function listMatchCandidates(req: ResolverRequest<MatchCandidatesInput>): Promise<MatchCandidate[]> {
  const projectKey = projectKeyFrom(req);
  const min = parseMinConfidence(req.payload?.minConfidence);
  const qualifies = (r: CommitRecord) =>
    r.status !== 'linked' && r.resolution === 'open' && (topOf(r)?.confidence ?? -1) >= min;

  const found: CommitRecord[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < MATCH_MAX_CALLS; i += 1) {
    const page = await listByProject(projectKey, qualifies, cursor, MATCH_PAGE_SIZE);
    found.push(...page.records);
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  found.sort((a, b) => b.date.localeCompare(a.date));
  return found
    .slice(0, MATCH_LIST_MAX)
    .map(toCandidate)
    .filter((c): c is MatchCandidate => c !== undefined);
}
