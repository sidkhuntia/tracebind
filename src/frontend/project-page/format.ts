import type { Suggestion, SuggestionSet } from '../../shared/types';

// Both the cached table cell and the live dialog should identify keyword scores.
export function formatSuggestion(item: Suggestion, source?: SuggestionSet['source']): string {
  const score = Math.round(item.confidence);
  const method = source === 'heuristic' ? ' · Keyword match' : source === 'llm' ? ' · AI match' : '';
  return `${item.issueKey} · ${score}%${method}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatDate(iso: string, now: number = Date.now()): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return iso;
  const age = now - time;
  if (age < 0 || age >= 7 * DAY) return new Date(time).toISOString().slice(0, 10);
  if (age < HOUR) return `${Math.max(1, Math.floor(age / MINUTE))} min ago`;
  if (age < DAY) return `${Math.floor(age / HOUR)} h ago`;
  return `${Math.floor(age / DAY)} d ago`;
}

// A suggestion at or above this confidence gets a one-click "Link to KEY" button.
export const QUICK_LINK_CONFIDENCE = 60;
// At or above this the match is strong enough to show as a success.
export const STRONG_CONFIDENCE = 85;

export type ConfidenceAppearance = 'success' | 'moved' | 'default';

export function confidenceAppearance(confidence: number): ConfidenceAppearance {
  if (confidence >= STRONG_CONFIDENCE) return 'success';
  if (confidence >= QUICK_LINK_CONFIDENCE) return 'moved';
  return 'default';
}

export function sourceLabel(source?: SuggestionSet['source']): string | undefined {
  if (source === 'llm') return 'AI match';
  if (source === 'heuristic') return 'Keyword match';
  return undefined;
}

export const plural = (count: number, one: string, many: string = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

// Mirrors COUNT_RECORD_CAP in the overview resolver; used only for the "Counting the newest 500 commits" note.
export const COUNT_RECORD_CAP = 500;
