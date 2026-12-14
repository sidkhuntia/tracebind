import { canBrowseProject } from '../clients/jira';
import { linkCommitToIssue, normalizeIssueKey } from '../linking/remote-link';
import { suggestForChange } from '../ranking/suggest-change';
import { suggestForCommit } from '../ranking/suggest';
import { toUserMessage } from '../shared/errors';
import type { CommitRecord } from '../shared/types';
import { findByHashPrefix, listByProject } from '../storage/commits';

interface JiraContext { accountId?: string; jira?: { projectKey?: string } }
export interface SuggestPayload { commitHash?: string; projectKey?: string; context?: JiraContext }
export interface SuggestChangePayload {
  projectKey?: string;
  message?: string;
  files?: string;
  diff?: string;
  branch?: string;
  context?: JiraContext;
}
export interface LinkPayload { commitHash?: string; issueKey?: string; projectKey?: string; context?: JiraContext }
export interface ListPayload { projectKey?: string; context?: JiraContext }

const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}$/;
const MAX_ROWS = 20;
const COUNT_CAP = 500;
const PAGE_LIMIT = 100;

type ProjectResolution = { projectKey: string } | { message: string };

const NO_ACCESS = 'Choose a Jira project you can browse, or ask its administrator for access.';
const ASK_PROJECT = 'Tell me which Jira project to search, for example SHOP.';

function resolveProject(payload: ListPayload): ProjectResolution {
  const raw = (payload.projectKey?.trim() || payload.context?.jira?.projectKey?.trim() || '').toUpperCase();
  if (!raw) return { message: ASK_PROJECT };
  if (!PROJECT_KEY_PATTERN.test(raw)) return { message: `"${raw}" isn't a valid Jira project key. Give me a key like SHOP.` };
  return { projectKey: raw };
}

const firstLine = (record: CommitRecord) => record.message.split('\n')[0]?.trim() ?? '';
const repoName = (record: CommitRecord) => `${record.repo.workspace}/${record.repo.slug}`;

export async function suggestIssueAction(payload: SuggestPayload): Promise<object | string> {
  const project = resolveProject(payload);
  if ('message' in project) return project.message;
  const hash = payload.commitHash?.trim();
  if (!hash) return 'Tell me which commit, by its hash (at least 7 characters).';
  try {
    if (!(await canBrowseProject(project.projectKey))) return NO_ACCESS;
    return await suggestFor(hash, project.projectKey);
  } catch (err) {
    return toUserMessage(err);
  }
}

async function suggestFor(hash: string, projectKey: string): Promise<object | string> {
  const lookup = await findByHashPrefix(hash, projectKey);
  if (lookup.kind === 'none') {
    return `I couldn't find commit ${hash} in ${projectKey}. Check the hash, or run Scan now in Tracebind settings.`;
  }
  if (lookup.kind === 'ambiguous') {
    return `${hash} matches ${lookup.count} commits. Give me at least 10 characters of the hash.`;
  }
  const { record } = lookup;
  const set = await suggestForCommit(record);
  return {
    commit: {
      shortHash: record.shortHash,
      firstLine: firstLine(record),
      repo: repoName(record),
      status: record.status,
      badKeys: record.badKeys,
      keyHint: record.keyHint,
      url: record.url,
    },
    suggestions: set.items.map((item) => ({ ...item, confidence: `${item.confidence}%` })),
    source: set.source,
    howToApply: `Open Jira → ${projectKey} → Apps → Tracebind to link it. Nothing is linked until a person approves it.`,
  };
}

const isUntracked = (record: CommitRecord) => record.status !== 'linked' && record.resolution === 'open';

async function collectUntracked(projectKey: string): Promise<CommitRecord[]> {
  const records: CommitRecord[] = [];
  let cursor: string | undefined;
  do {
    const page = await listByProject(projectKey, isUntracked, cursor, PAGE_LIMIT);
    records.push(...page.records);
    cursor = page.nextCursor;
  } while (cursor && records.length < COUNT_CAP);
  return records.slice(0, COUNT_CAP);
}

export async function listUntrackedAction(payload: ListPayload): Promise<object | string> {
  const project = resolveProject(payload);
  if ('message' in project) return project.message;
  try {
    if (!(await canBrowseProject(project.projectKey))) return NO_ACCESS;
    const records = await collectUntracked(project.projectKey);
    const rows = [...records].sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_ROWS);
    return {
      projectKey: project.projectKey,
      total: records.length,
      totalIsCapped: records.length >= COUNT_CAP,
      showing: rows.length,
      commits: rows.map((record) => ({
        shortHash: record.shortHash,
        firstLine: firstLine(record),
        repo: repoName(record),
        status: record.status,
        keyHint: record.keyHint,
        date: record.date.slice(0, 10),
      })),
    };
  } catch (err) {
    return toUserMessage(err);
  }
}

// Pre-commit lookup for coding agents: nothing is stored and nothing is linked.
export async function suggestIssueForChangeAction(payload: SuggestChangePayload): Promise<object | string> {
  const project = resolveProject(payload);
  if ('message' in project) return project.message;
  const message = payload.message?.trim();
  if (!message) return 'Give me the planned commit message or a short description of the change.';
  try {
    if (!(await canBrowseProject(project.projectKey))) return NO_ACCESS;
    return await suggestForChange({
      projectKey: project.projectKey,
      message,
      files: payload.files,
      diff: payload.diff,
      branch: payload.branch?.trim() || undefined,
    });
  } catch (err) {
    return toUserMessage(err);
  }
}

// Links a stored commit to an issue the caller named. Rovo asks the user to
// confirm UPDATE actions first. The link is written as the invoking user.
// Forge passes the invoking user in more than one place depending on how the
// action was called (Rovo Chat, Rovo Studio, or an external MCP client), so
// check each documented location before giving up.
interface InvocationContext { principal?: { accountId?: string }; accountId?: string }
export function invokingAccountId(payload: LinkPayload, invocation?: InvocationContext): string | undefined {
  return payload.context?.accountId || invocation?.principal?.accountId || invocation?.accountId || undefined;
}

export async function linkCommitAction(payload: LinkPayload, invocation?: InvocationContext): Promise<object | string> {
  const project = resolveProject(payload);
  if ('message' in project) return project.message;
  const hash = payload.commitHash?.trim();
  if (!hash) return 'Tell me which commit, by its hash (at least 7 characters).';
  const rawKey = payload.issueKey?.trim();
  if (!rawKey) return 'Tell me which issue to link it to, for example SHOP-12. I never choose one on my own.';
  try {
    if (!(await canBrowseProject(project.projectKey))) return NO_ACCESS;
    const lookup = await findByHashPrefix(hash, project.projectKey);
    if (lookup.kind === 'none') {
      return `I couldn't find commit ${hash} in ${project.projectKey}. Check the hash, or run Scan now in Tracebind settings.`;
    }
    if (lookup.kind === 'ambiguous') {
      return `${hash} matches ${lookup.count} commits. Give me at least 10 characters of the hash.`;
    }
    const { record } = lookup;
    if (record.resolution !== 'open' || record.status === 'linked') {
      const existing = record.resolvedIssueKey ?? record.validKeys[0];
      return existing
        ? `Commit ${record.shortHash} is already tracked under ${existing}. Nothing was changed.`
        : `Commit ${record.shortHash} is already resolved (${record.resolution}). Nothing was changed.`;
    }
    const issueKey = normalizeIssueKey(rawKey);
    const accountId = invokingAccountId(payload, invocation);
    if (!accountId) return "I couldn't tell who you are, so I didn't link anything. Link it from the Tracebind page in Jira instead.";
    const linked = await linkCommitToIssue(record, issueKey, accountId);
    return {
      linked: true,
      commit: { shortHash: record.shortHash, firstLine: firstLine(record), repo: repoName(record) },
      issueKey: linked.issueKey,
    };
  } catch (err) {
    return toUserMessage(err);
  }
}
