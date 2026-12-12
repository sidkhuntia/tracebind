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
