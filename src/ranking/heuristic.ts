import type { Suggestion } from '../shared/types';
import { pathTokens, tokenize } from './tokenize';

export interface RankCandidate {
  key: string;
  summary: string;
  labels: string[];
  components: string[];
  issueType: string;
  updated: string;
}

export interface RankCommit {
  message: string;
  files: string[];
  keyHint?: string;
}

/** What is already known about an issue from commits linked to it. */
export interface SiblingInfo {
  files: Set<string>;
  /** First lines of the linked commits' messages, newest first. */
  messages: string[];
}

/** Issue key -> evidence from the commits already linked to that issue. */
export type SiblingMap = Map<string, SiblingInfo>;

export interface Scored {
  candidate: RankCandidate;
  score: number;
  matched: string[];
  hinted: boolean;
  /** Weight added by the sibling-commit signal (0 when there is none). */
  siblingScore?: number;
  /** Paths this commit shares (exactly) with the issue's linked commits. */
  siblingFiles?: string[];
}

const MESSAGE_WEIGHT = 3;
const PATH_WEIGHT = 2;
const HINT_BONUS = 10;
const RECENCY_DAYS = 30;
const DAY_MS = 86_400_000;
const CONFIDENCE_CAP = 85;
const REASON_LIMIT = 120;
const SIBLING_EXACT_WEIGHT = 3;
const SIBLING_DIR_WEIGHT = 1;
const SIBLING_CAP = 9;

const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

// Exact path match = 3, same directory = 1, per changed file; capped so one big issue cannot dominate.
function siblingOverlap(files: string[], sibling: SiblingInfo | undefined): { score: number; exact: string[] } {
  if (!sibling || sibling.files.size === 0 || files.length === 0) return { score: 0, exact: [] };
  const dirs = new Set([...sibling.files].map(dirOf).filter(Boolean));
  const exact: string[] = [];
  let score = 0;
  for (const file of new Set(files)) {
    if (sibling.files.has(file)) {
      exact.push(file);
      score += SIBLING_EXACT_WEIGHT;
    } else if (dirs.has(dirOf(file))) {
      score += SIBLING_DIR_WEIGHT;
    }
  }
  return { score: Math.min(SIBLING_CAP, score), exact };
}

function overlap(a: string[], b: Set<string>): string[] {
  return a.filter((token) => b.has(token));
}

function recencyBonus(updated: string, now: Date): number {
  const time = Date.parse(updated);
  if (Number.isNaN(time)) return 0;
  const ageDays = (now.getTime() - time) / DAY_MS;
  return Math.min(1, Math.max(0, 1 - ageDays / RECENCY_DAYS));
}

function scoreOne(
  messageTokens: string[],
  fileTokens: string[],
  commit: RankCommit,
  candidate: RankCandidate,
  now: Date,
  siblings?: SiblingMap,
): Scored {
  const summaryTokens = new Set(tokenize(candidate.summary));
  const tagTokens = new Set(tokenize([...candidate.labels, ...candidate.components].join(' ')));
  const messageHits = overlap(messageTokens, summaryTokens);
  const pathHits = overlap(fileTokens, tagTokens);
  const hinted = commit.keyHint !== undefined && candidate.key === commit.keyHint;
  const sibling = siblingOverlap(commit.files, siblings?.get(candidate.key));
  const score =
    MESSAGE_WEIGHT * messageHits.length +
    PATH_WEIGHT * pathHits.length +
    sibling.score +
    recencyBonus(candidate.updated, now) +
    (hinted ? HINT_BONUS : 0);
  const scored: Scored = { candidate, score, matched: [...new Set([...messageHits, ...pathHits])], hinted };
  if (sibling.score > 0) {
    scored.siblingScore = sibling.score;
    scored.siblingFiles = sibling.exact;
  }
  return scored;
}

function compareScored(a: Scored, b: Scored): number {
  if (b.score !== a.score) return b.score - a.score;
  const byUpdated = (Date.parse(b.candidate.updated) || 0) - (Date.parse(a.candidate.updated) || 0);
  if (byUpdated !== 0) return byUpdated;
  return a.candidate.key.localeCompare(b.candidate.key);
}

export function scoreCandidates(commit: RankCommit, candidates: RankCandidate[], now: Date, siblings?: SiblingMap): Scored[] {
  const messageTokens = tokenize(commit.message);
  const fileTokens = pathTokens(commit.files);
  return candidates
    .map((candidate) => scoreOne(messageTokens, fileTokens, commit, candidate, now, siblings))
    .sort(compareScored);
}

export function shortlist(scored: Scored[], n = 15): RankCandidate[] {
  return scored.slice(0, n).map((entry) => entry.candidate);
}

function reasonFor(entry: Scored): string {
  if (entry.hinted) return 'Likely intended key';
  if (entry.siblingScore) {
    const where = entry.siblingFiles?.length ? 'the same files' : 'the same folders';
    return `Touches ${where} as ${entry.candidate.key}'s commits`.slice(0, REASON_LIMIT);
  }
  return `Matches: ${entry.matched.slice(0, 3).join(', ')}`.slice(0, REASON_LIMIT);
}

export function heuristicSuggestions(scored: Scored[], count = 3): Suggestion[] {
  const maxScore = scored.reduce((max, entry) => Math.max(max, entry.score), 0);
  if (maxScore <= 0) return [];
  return scored
    .filter((entry) => entry.hinted || entry.matched.length > 0 || (entry.siblingScore ?? 0) > 0)
    .slice(0, count)
    .map((entry) => ({
      issueKey: entry.candidate.key,
      summary: entry.candidate.summary,
      confidence: Math.min(CONFIDENCE_CAP, Math.round((100 * entry.score) / maxScore)),
      reason: reasonFor(entry),
    }));
}
