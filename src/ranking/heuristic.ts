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

export interface Scored {
  candidate: RankCandidate;
  score: number;
  matched: string[];
  hinted: boolean;
}

const MESSAGE_WEIGHT = 3;
const PATH_WEIGHT = 2;
const HINT_BONUS = 10;
const RECENCY_DAYS = 30;
const DAY_MS = 86_400_000;
const CONFIDENCE_CAP = 85;
const REASON_LIMIT = 120;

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
): Scored {
  const summaryTokens = new Set(tokenize(candidate.summary));
  const tagTokens = new Set(tokenize([...candidate.labels, ...candidate.components].join(' ')));
  const messageHits = overlap(messageTokens, summaryTokens);
  const pathHits = overlap(fileTokens, tagTokens);
  const hinted = commit.keyHint !== undefined && candidate.key === commit.keyHint;
  const score =
    MESSAGE_WEIGHT * messageHits.length +
    PATH_WEIGHT * pathHits.length +
    recencyBonus(candidate.updated, now) +
    (hinted ? HINT_BONUS : 0);
  return { candidate, score, matched: [...new Set([...messageHits, ...pathHits])], hinted };
}

function compareScored(a: Scored, b: Scored): number {
  if (b.score !== a.score) return b.score - a.score;
  const byUpdated = (Date.parse(b.candidate.updated) || 0) - (Date.parse(a.candidate.updated) || 0);
  if (byUpdated !== 0) return byUpdated;
  return a.candidate.key.localeCompare(b.candidate.key);
}

export function scoreCandidates(commit: RankCommit, candidates: RankCandidate[], now: Date): Scored[] {
  const messageTokens = tokenize(commit.message);
  const fileTokens = pathTokens(commit.files);
  return candidates
    .map((candidate) => scoreOne(messageTokens, fileTokens, commit, candidate, now))
    .sort(compareScored);
}

export function shortlist(scored: Scored[], n = 15): RankCandidate[] {
  return scored.slice(0, n).map((entry) => entry.candidate);
}

function reasonFor(entry: Scored): string {
  if (entry.hinted) return 'Likely intended key';
  return `Matches: ${entry.matched.slice(0, 3).join(', ')}`.slice(0, REASON_LIMIT);
}

export function heuristicSuggestions(scored: Scored[], count = 3): Suggestion[] {
  const maxScore = scored.reduce((max, entry) => Math.max(max, entry.score), 0);
  if (maxScore <= 0) return [];
  return scored
    .filter((entry) => entry.hinted || entry.matched.length > 0)
    .slice(0, count)
    .map((entry) => ({
      issueKey: entry.candidate.key,
      summary: entry.candidate.summary,
      confidence: Math.min(CONFIDENCE_CAP, Math.round((100 * entry.score) / maxScore)),
      reason: reasonFor(entry),
    }));
}
