import { TracebindError } from '../shared/errors';
import type { CommitRecord, CommitRow } from '../shared/types';
import { getCommitById, listByProject, setResolution } from '../storage/commits';
import { accountIdFrom, projectKeyFrom, type ResolverRequest } from './context';
import type { CommitPage, CommitTab } from './types';

const PAGE_SIZE = 50;

const TAB_FILTERS: Record<CommitTab, (r: CommitRecord) => boolean> = {
  untracked: (r) => r.status !== 'linked' && r.resolution === 'open',
  ignored: (r) => r.resolution === 'ignored',
  resolved: (r) => r.resolution === 'linked' || r.resolution === 'created',
};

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
    resolution: record.resolution,
    repo: `${record.repo.workspace}/${record.repo.slug}`,
  };
  if (record.keyHint) row.keyHint = record.keyHint;
  if (record.resolvedIssueKey) row.resolvedIssueKey = record.resolvedIssueKey;
  const top = record.suggestions?.items[0];
  if (top) {
    row.topSuggestion = top;
    row.suggestionSource = record.suggestions?.source;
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

export async function ignoreCommit(req: ResolverRequest<{ id?: unknown }>): Promise<Record<string, never>> {
  const { id, record } = await loadOwnCommit(req);
  if (record.resolution !== 'open') {
    throw new TracebindError('not_open', 'That commit is already resolved or ignored. Reload the page to see its current state.');
  }
  await setResolution(id, 'ignored', { accountId: accountIdFrom(req) });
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
