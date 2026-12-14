import { getDiff } from '../clients/bitbucket';
import { searchOpenIssues } from '../clients/jira';
import { log } from '../shared/log';
import type { CommitRecord, SuggestionSet } from '../shared/types';
import { commitId, listByProject, saveSuggestions } from '../storage/commits';
import { heuristicSuggestions, scoreCandidates, shortlist } from './heuristic';
import type { RankCandidate, Scored, SiblingMap } from './heuristic';
import { buildPrompt, parseSuggestions } from './llm';
import { rankWithLlm } from './llm-client';

const SHORTLIST_SIZE = 15;
const TOP_N = 3;
const DIFF_BYTES = 4096;
const SIBLING_RECORD_CAP = 400;
const SIBLING_PAGE = 100;
const MAX_SIBLING_FILES = 60;

function emptySet(): SuggestionSet {
  return { items: [], source: 'heuristic', createdAt: new Date().toISOString() };
}

async function diffOrUndefined(record: CommitRecord): Promise<string | undefined> {
  try {
    return await getDiff(record.repo, record.hash, DIFF_BYTES);
  } catch {
    log('suggest_diff_unavailable', { projectKey: record.projectKey });
    return undefined;
  }
}

const hasIssue = (r: CommitRecord): boolean => r.validKeys.length > 0 || Boolean(r.resolvedIssueKey);

/**
 * One bounded storage sweep (at most ~400 records) of this project's commits that already belong to an issue.
 * Returns issueKey -> the files and message first lines of those commits, newest first.
 * Callers that suggest for many commits should call this once and pass the result in.
 */
export async function loadSiblings(projectKey: string): Promise<SiblingMap> {
  const siblings: SiblingMap = new Map();
  let seen = 0;
  let cursor: string | undefined;
  while (seen < SIBLING_RECORD_CAP) {
    const page = await listByProject(projectKey, hasIssue, cursor, SIBLING_PAGE);
    for (const record of page.records) {
      if (seen++ >= SIBLING_RECORD_CAP) break;
      const keys = new Set([...record.validKeys, ...(record.resolvedIssueKey ? [record.resolvedIssueKey] : [])]);
      for (const key of keys) {
        const entry = siblings.get(key) ?? { files: new Set<string>(), messages: [] };
        for (const file of record.files) if (entry.files.size < MAX_SIBLING_FILES) entry.files.add(file);
        entry.messages.push(record.message.split('\n')[0].trim());
        siblings.set(key, entry);
      }
    }
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  return siblings;
}

async function llmSet(record: CommitRecord, candidates: RankCandidate[], siblings: SiblingMap): Promise<SuggestionSet | null> {
  const diff = await diffOrUndefined(record);
  const prompt = buildPrompt(
    { shortHash: record.shortHash, message: record.message, files: record.files, diff, repo: `${record.repo.workspace}/${record.repo.slug}` },
    candidates,
    siblings,
  );
  try {
    const reply = await rankWithLlm(prompt);
    log('suggest_llm_usage', { inputTokens: reply.inputTokens ?? -1, outputTokens: reply.outputTokens ?? -1 });
    const items = parseSuggestions(reply.text, candidates);
    return items ? { items, source: 'llm', createdAt: new Date().toISOString() } : null;
  } catch {
    return null;
  }
}

function heuristicSet(scored: Scored[]): SuggestionSet {
  return { items: heuristicSuggestions(scored, TOP_N), source: 'heuristic', createdAt: new Date().toISOString() };
}

export async function suggestForCommit(
  record: CommitRecord,
  opts: { refresh?: boolean; siblings?: SiblingMap } = {},
): Promise<SuggestionSet> {
  if (record.suggestions && !opts.refresh) return record.suggestions;

  const candidates = await searchOpenIssues(record.projectKey);
  // Sibling evidence is a bonus: if the sweep fails, rank without it.
  const siblings = opts.siblings ?? (await loadSiblings(record.projectKey).catch(() => new Map() as SiblingMap));
  const scored = scoreCandidates(record, candidates, new Date(), siblings);
  const top = shortlist(scored, SHORTLIST_SIZE);
  if (top.length === 0) return emptySet();

  const set = (await llmSet(record, top, siblings)) ?? heuristicSet(scored);
  log('suggest_done', { source: set.source, count: set.items.length });
  await saveSuggestions(commitId(record.repo, record.hash), set);
  return set;
}
