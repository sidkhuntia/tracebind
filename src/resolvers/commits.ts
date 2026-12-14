import { detectAgent } from '../scanner/detect-agent';
import { flagReasonFor } from '../scanner/flag-reason';
import { TracebindError } from '../shared/errors';
import { WAIVE_NOTE_MAX, WAIVE_REASONS, type CommitRecord, type CommitRow, type WaiveReason } from '../shared/types';
import { getCommitById, listByProject, setResolution } from '../storage/commits';
import { accountIdFrom, projectKeyFrom, type ResolverRequest } from './context';
import type { CommitPage, CommitTab, IgnoreCommitInput } from './types';

const PAGE_SIZE = 50;

const TAB_FILTERS: Record<CommitTab, (r: CommitRecord) => boolean> = {
  untracked: (r) => r.status !== 'linked' && r.resolution === 'open',
  ignored: (r) => r.resolution === 'ignored',
  resolved: (r) => r.resolution === 'linked' || r.resolution === 'created',
};

export const agentOf = (record: CommitRecord): string | undefined =>
  record.agent ?? detectAgent(record.message, record.authorName);

export function toCommitRow(record: CommitRecord): CommitRow {
  const row: CommitRow = {
    id: `${record.repo.workspace}:${record.repo.slug}:${record.hash}`,
    shortHash: record.shortHash,
    url: record.url,
    firstLine: record.message.split('\n')[0].trim(),
    authorName: record.authorName,
    date: record.date,
    status: record.status,
    badKeys: record.badKeys,
    flagReason: flagReasonFor(record),
    resolution: record.resolution,
    repo: `${record.repo.workspace}/${record.repo.slug}`,
  };
  if (record.keyHint) row.keyHint = record.keyHint;
  if (record.resolvedIssueKey) row.resolvedIssueKey = record.resolvedIssueKey;
  if (record.resolvedBy) row.resolvedBy = record.resolvedBy;
  if (record.resolvedAt) row.resolvedAt = record.resolvedAt;
  if (record.waiveReason) row.waiveReason = record.waiveReason;
  if (record.waiveNote) row.waiveNote = record.waiveNote;
  // Records scanned before agent detection existed lack the field, so compute it on the fly.
  const agent = agentOf(record);
  if (agent) row.agent = agent;
  if (record.suggestions) {
    row.suggestionCount = record.suggestions.items.length;
    row.suggestionSource = record.suggestions.source;
    const top = record.suggestions.items[0];
    if (top) row.topSuggestion = top;
  }
  return row;
}

function isTab(value: unknown): value is CommitTab {
  return typeof value === 'string' && Object.hasOwn(TAB_FILTERS, value);
}

export async function listCommits(req: ResolverRequest<{ tab?: unknown; cursor?: unknown }>): Promise<CommitPage> {
  const projectKey = projectKeyFrom(req);
  const { tab, cursor } = req.payload ?? {};
  if (!isTab(tab)) throw new TracebindError('invalid_tab', 'Unknown tab. Reload the page and try again.');
  const page = await listByProject(projectKey, TAB_FILTERS[tab], typeof cursor === 'string' ? cursor : undefined, PAGE_SIZE);
  return { rows: page.records.map(toCommitRow), nextCursor: page.nextCursor };
}

async function loadOwnCommit(req: ResolverRequest<{ id?: unknown }>): Promise<{ id: string; record: CommitRecord }> {
  const projectKey = projectKeyFrom(req);
  const id = req.payload?.id;
  if (typeof id !== 'string') throw new TracebindError('invalid_id', 'Missing commit id. Reload the page and try again.');
  const record = await getCommitById(id);
  if (!record || record.projectKey !== projectKey) {
    throw new TracebindError('commit_not_found', "Tracebind couldn't find that commit in this project. Reload the page and try again.");
  }
  return { id, record };
}

function parseWaive(payload: IgnoreCommitInput | undefined): { reason: WaiveReason; note?: string } {
  const reason = payload?.reason ?? 'other';
  if (typeof reason !== 'string' || !(WAIVE_REASONS as string[]).includes(reason)) {
    throw new TracebindError('invalid_waive_reason', 'Choose a reason from the list, then try again.');
  }
  const rawNote = payload?.note;
  if (rawNote !== undefined && rawNote !== null && typeof rawNote !== 'string') {
    throw new TracebindError('invalid_waive_note', 'The note must be text.');
  }
  const note = typeof rawNote === 'string' ? rawNote.trim() : '';
  if (note.length > WAIVE_NOTE_MAX) {
    throw new TracebindError('waive_note_too_long', `Keep the note to ${WAIVE_NOTE_MAX} characters or fewer.`);
  }
  return { reason: reason as WaiveReason, ...(note ? { note } : {}) };
}

export async function ignoreCommit(req: ResolverRequest<IgnoreCommitInput>): Promise<Record<string, never>> {
  const waive = parseWaive(req.payload);
  const { id, record } = await loadOwnCommit(req);
  if (record.resolution !== 'open') {
    throw new TracebindError('not_open', 'That commit is already resolved or ignored. Reload the page to see its current state.');
  }
  await setResolution(id, 'ignored', { accountId: accountIdFrom(req), waiveReason: waive.reason, waiveNote: waive.note });
  return {};
}

export async function restoreCommit(req: ResolverRequest<{ id?: unknown }>): Promise<Record<string, never>> {
  const { id, record } = await loadOwnCommit(req);
  if (record.resolution !== 'ignored') {
    throw new TracebindError('not_ignored', 'Only ignored commits can be restored. Reload the page to see its current state.');
  }
  await setResolution(id, 'open', { accountId: accountIdFrom(req) });
  return {};
}
