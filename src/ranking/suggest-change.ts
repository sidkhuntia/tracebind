import { bulkFetchIssues, searchOpenIssues } from '../clients/jira';
import { extractKeyTokens } from '../scanner/extract-keys';
import { log } from '../shared/log';
import type { Suggestion } from '../shared/types';
import { heuristicSuggestions, scoreCandidates, shortlist } from './heuristic';
import type { RankCandidate, Scored } from './heuristic';
import { buildPrompt, parseSuggestions } from './llm';
import { rankWithLlm } from './llm-client';

// Ranks Jira issues for a change that is NOT committed yet (a planned commit
// message, file list and diff excerpt from a coding agent). Same pipeline as
// suggestForCommit, but there is no stored commit record and nothing is cached.

const SHORTLIST_SIZE = 15;
const TOP_N = 3;
const MAX_FILES = 50;
const MAX_DIFF_BYTES = 4096;
export const RECOMMEND_THRESHOLD = 70;

export interface ChangeInput {
  projectKey: string;
  message: string;
  files?: string;
  diff?: string;
  branch?: string;
}

export interface ChangeSuggestions {
  projectKey: string;
  alreadyTracked?: { issueKey: string; summary: string };
  suggestions: { issueKey: string; summary: string; confidence: string; reason: string }[];
  source: 'llm' | 'heuristic' | 'none';
  recommended: { issueKey: string; commitMessage: string } | null;
  guidance: string;
}

/** Splits a newline- or comma-separated path list, trims, dedupes and caps it. */
export function parseFiles(raw: string | undefined): string[] {
  const paths = (raw ?? '').split(/[\n,]/).map((path) => path.trim()).filter(Boolean);
  return [...new Set(paths)].slice(0, MAX_FILES);
}

/** Cuts text to a byte budget without leaving a broken multi-byte character. */
export function truncateDiff(diff: string | undefined): string | undefined {
  if (!diff) return undefined;
  const bytes = new TextEncoder().encode(diff);
  if (bytes.length <= MAX_DIFF_BYTES) return diff;
  return new TextDecoder().decode(bytes.slice(0, MAX_DIFF_BYTES)).replace(/�+$/, '');
}

const firstLineOf = (message: string): string => message.split('\n')[0]?.trim() ?? '';

/** Finds a key of this project in the message or branch that really exists in Jira. */
async function findTrackedKey(projectKey: string, text: string): Promise<{ issueKey: string; summary: string } | undefined> {
  const keys = [...new Set(extractKeyTokens(text).filter((token) => token.prefix === projectKey).map((token) => `${token.prefix}-${token.number}`))];
  if (keys.length === 0) return undefined;
  const { found } = await bulkFetchIssues(keys);
  for (const key of keys) {
    const issue = found.get(key);
    if (issue) return { issueKey: key, summary: issue.summary };
  }
  return undefined;
}

async function rankLlm(input: ChangeInput, files: string[], diff: string | undefined, candidates: RankCandidate[]): Promise<Suggestion[] | null> {
  const prompt = buildPrompt(
    { shortHash: 'planned', message: input.message, files, diff, repo: input.branch ? `branch ${input.branch}` : 'working tree' },
    candidates,
  );
  try {
    const reply = await rankWithLlm(prompt);
    log('suggest_change_llm_usage', { inputTokens: reply.inputTokens ?? -1, outputTokens: reply.outputTokens ?? -1 });
    return parseSuggestions(reply.text, candidates);
  } catch {
    return null;
  }
}

function build(input: ChangeInput, items: Suggestion[], source: ChangeSuggestions['source']): ChangeSuggestions {
  const top = items[0];
  const recommended =
    top && top.confidence >= RECOMMEND_THRESHOLD
      ? { issueKey: top.issueKey, commitMessage: `${top.issueKey} ${firstLineOf(input.message)}` }
      : null;
  return {
    projectKey: input.projectKey,
    suggestions: items.map((item) => ({ ...item, confidence: `${item.confidence}%` })),
    source,
    recommended,
    guidance: recommended
      ? 'Use recommended.commitMessage if the user agrees. These are suggestions, not facts.'
      : items.length > 0
        ? 'No confident match. Show these options and ask the user which issue to use. Never invent a key.'
        : 'No matching open issue. Ask the user for a key or to create a ticket. Never invent a key.',
  };
}

export async function suggestForChange(input: ChangeInput): Promise<ChangeSuggestions> {
  const tracked = await findTrackedKey(input.projectKey, `${input.message}\n${input.branch ?? ''}`);
  if (tracked) {
    return {
      projectKey: input.projectKey,
      alreadyTracked: tracked,
      suggestions: [],
      source: 'none',
      recommended: null,
      guidance: `This change already references ${tracked.issueKey}. No Jira key needs to be added.`,
    };
  }

  const files = parseFiles(input.files);
  const diff = truncateDiff(input.diff);
  const candidates = await searchOpenIssues(input.projectKey);
  const scored: Scored[] = scoreCandidates(
    { message: `${input.message}\n${input.branch ?? ''}`, files },
    candidates,
    new Date(),
  );
  const top = shortlist(scored, SHORTLIST_SIZE);
  if (top.length === 0) return build(input, [], 'heuristic');

  const llm = await rankLlm(input, files, diff, top);
  const result = llm ? build(input, llm, 'llm') : build(input, heuristicSuggestions(scored, TOP_N), 'heuristic');
  log('suggest_change_done', { source: result.source, count: result.suggestions.length });
  return result;
}
