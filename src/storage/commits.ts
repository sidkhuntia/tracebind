import { WhereConditions, kvs } from '@forge/kvs';
import { TracebindError } from '../shared/errors';
import type { CommitRecord, RepoRef, Resolution, SuggestionSet, WaiveReason } from '../shared/types';
import { commitKey, commitPrefix, hashPointerKey } from './keys';

const MIN_PREFIX_LENGTH = 7;
const HASH_POINTER_PREFIX = 'h:';
const KVS_PAGE_SIZE = 100;
const DEFAULT_LIST_LIMIT = 50;
const MAX_LIST_PAGES = 20;

interface HashPointer { projectKey: string; workspace: string; slug: string }

export type HashLookup = { kind: 'found'; record: CommitRecord } | { kind: 'none' } | { kind: 'ambiguous'; count: number };

export function commitId(repo: RepoRef, hash: string): string {
  return `${repo.workspace}:${repo.slug}:${hash}`;
}

function parseCommitId(id: string): { repo: RepoRef; hash: string } | undefined {
  const [workspace, slug, hash, ...rest] = id.split(':');
  if (!workspace || !slug || !hash || rest.length > 0) return undefined;
  return { repo: { workspace, slug }, hash };
}

const keyFor = (record: Pick<CommitRecord, 'projectKey' | 'repo' | 'hash'>) =>
  commitKey(record.projectKey, record.repo.workspace, record.repo.slug, record.hash);

// A rescan refreshes the facts about a commit but must never undo a person's decision.
function mergeWithExisting(incoming: CommitRecord, existing: CommitRecord | undefined): CommitRecord {
  if (!existing) return incoming;
  const merged: CommitRecord = { ...incoming, resolution: existing.resolution };
  if (existing.resolvedIssueKey !== undefined) merged.resolvedIssueKey = existing.resolvedIssueKey;
  if (existing.resolvedBy !== undefined) merged.resolvedBy = existing.resolvedBy;
  if (existing.resolvedAt !== undefined) merged.resolvedAt = existing.resolvedAt;
  if (existing.waiveReason !== undefined) merged.waiveReason = existing.waiveReason;
  if (existing.waiveNote !== undefined) merged.waiveNote = existing.waiveNote;
  if (existing.suggestions !== undefined) merged.suggestions = existing.suggestions;
  return merged;
}

export async function saveCommit(rec: CommitRecord): Promise<void> {
  const key = keyFor(rec);
  const existing = await kvs.get<CommitRecord>(key);
  await kvs.set(key, mergeWithExisting(rec, existing));
  const pointer: HashPointer = { projectKey: rec.projectKey, workspace: rec.repo.workspace, slug: rec.repo.slug };
  await kvs.set(hashPointerKey(rec.hash), pointer);
}

export async function getCommitById(id: string): Promise<CommitRecord | undefined> {
  const parsed = parseCommitId(id);
  if (!parsed) return undefined;
  const pointer = await kvs.get<HashPointer>(hashPointerKey(parsed.hash));
  if (!pointer || pointer.workspace !== parsed.repo.workspace || pointer.slug !== parsed.repo.slug) return undefined;
  return kvs.get<CommitRecord>(commitKey(pointer.projectKey, pointer.workspace, pointer.slug, parsed.hash));
}

async function requireCommit(id: string): Promise<CommitRecord> {
  const record = await getCommitById(id);
  if (!record) throw new TracebindError('commit_not_found', "Tracebind couldn't find that commit. Run Scan now in Settings, then try again.");
  return record;
}

export async function findByHashPrefix(prefix: string, projectKey?: string): Promise<HashLookup> {
  const cleaned = prefix.trim().toLowerCase();
  if (cleaned.length < MIN_PREFIX_LENGTH || !/^[0-9a-f]+$/.test(cleaned)) {
    throw new TracebindError('invalid_hash', `Use at least ${MIN_PREFIX_LENGTH} hexadecimal characters of the commit hash.`);
  }
  const { results } = await kvs.query().where('key', WhereConditions.beginsWith(hashPointerKey(cleaned))).limit(KVS_PAGE_SIZE).getMany<HashPointer>();
  const entries = results.filter((entry) => !projectKey || entry.value.projectKey === projectKey);
  if (entries.length === 0) return { kind: 'none' };
  if (entries.length > 1) return { kind: 'ambiguous', count: entries.length };
  const [{ key, value }] = entries;
  const record = await kvs.get<CommitRecord>(commitKey(value.projectKey, value.workspace, value.slug, key.slice(HASH_POINTER_PREFIX.length)));
  return record ? { kind: 'found', record } : { kind: 'none' };
}

export async function listByProject(
  projectKey: string,
  filter: (r: CommitRecord) => boolean,
  cursor?: string,
  limit: number = DEFAULT_LIST_LIMIT,
): Promise<{ records: CommitRecord[]; nextCursor?: string }> {
  const pageSize = Math.min(Math.max(limit, 1), KVS_PAGE_SIZE);
  const records: CommitRecord[] = [];
  let next = cursor;
  // The filter runs after the read, so keep paging until we have enough matches or run out of rows.
  for (let i = 0; i < MAX_LIST_PAGES; i += 1) {
    let query = kvs.query().where('key', WhereConditions.beginsWith(commitPrefix(projectKey))).limit(pageSize);
    if (next) query = query.cursor(next);
    const page = await query.getMany<CommitRecord>();
    records.push(...page.results.map((entry) => entry.value).filter(filter));
    next = page.nextCursor;
    if (!next || records.length >= limit) break;
  }
  records.sort((a, b) => b.date.localeCompare(a.date));
  return { records, nextCursor: next };
}

export async function setResolution(
  id: string,
  resolution: Resolution,
  extra: { issueKey?: string; accountId?: string; waiveReason?: WaiveReason; waiveNote?: string } = {},
): Promise<CommitRecord> {
  const record = await requireCommit(id);
  const updated: CommitRecord = { ...record, resolution };
  delete updated.resolvedIssueKey;
  delete updated.resolvedBy;
  delete updated.resolvedAt;
  // A waive reason only makes sense while the commit is ignored; restoring or linking clears it.
  delete updated.waiveReason;
  delete updated.waiveNote;
  if (resolution === 'ignored') {
    if (extra.waiveReason) updated.waiveReason = extra.waiveReason;
    if (extra.waiveNote) updated.waiveNote = extra.waiveNote;
  }
  if (resolution !== 'open') {
    updated.resolvedAt = new Date().toISOString();
    if (extra.accountId) updated.resolvedBy = extra.accountId;
    if (extra.issueKey) updated.resolvedIssueKey = extra.issueKey;
  }
  await kvs.set(keyFor(updated), updated);
  return updated;
}

export async function saveSuggestions(id: string, s: SuggestionSet): Promise<void> {
  const record = await requireCommit(id);
  await kvs.set(keyFor(record), { ...record, suggestions: s });
}
