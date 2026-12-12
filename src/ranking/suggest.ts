import { getDiff } from '../clients/bitbucket';
import { searchOpenIssues } from '../clients/jira';
import { log } from '../shared/log';
import type { CommitRecord, SuggestionSet } from '../shared/types';
import { commitId, saveSuggestions } from '../storage/commits';
import { heuristicSuggestions, scoreCandidates, shortlist } from './heuristic';
import type { RankCandidate, Scored } from './heuristic';
import { buildPrompt, parseSuggestions } from './llm';
import { rankWithLlm } from './llm-client';

const SHORTLIST_SIZE = 15;
const TOP_N = 3;
const DIFF_BYTES = 4096;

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

async function llmSet(record: CommitRecord, candidates: RankCandidate[]): Promise<SuggestionSet | null> {
  const diff = await diffOrUndefined(record);
  const prompt = buildPrompt(
    { shortHash: record.shortHash, message: record.message, files: record.files, diff, repo: `${record.repo.workspace}/${record.repo.slug}` },
    candidates,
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

export async function suggestForCommit(record: CommitRecord, opts: { refresh?: boolean } = {}): Promise<SuggestionSet> {
  if (record.suggestions && !opts.refresh) return record.suggestions;

  const candidates = await searchOpenIssues(record.projectKey);
  const scored = scoreCandidates(record, candidates, new Date());
  const top = shortlist(scored, SHORTLIST_SIZE);
  if (top.length === 0) return emptySet();

  const set = (await llmSet(record, top)) ?? heuristicSet(scored);
  log('suggest_done', { source: set.source, count: set.items.length });
  await saveSuggestions(commitId(record.repo, record.hash), set);
  return set;
}
