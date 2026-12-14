import { loadSiblings, suggestForCommit } from '../ranking/suggest';
import { log } from '../shared/log';
import { listByProject } from '../storage/commits';
import type { CommitRecord } from '../shared/types';

/** At most this many commits are pre-matched per scan job (LLM budget: 100 requests/min). */
export const AUTO_SUGGEST_CAP = 50;
export const AUTO_SUGGEST_CONCURRENCY = 3;

export const needsSuggestions = (r: CommitRecord): boolean => r.status !== 'linked' && r.resolution === 'open' && !r.suggestions;

const keyOf = (r: CommitRecord) => `${r.repo.workspace}/${r.repo.slug}/${r.hash}`;

/**
 * Pre-matches the commits a scan just saved plus any older open commits that still have no
 * suggestions (for example, ones stored before auto-suggest existed), newest first, capped.
 * Each scan fills more of the backlog until every open commit has a suggestion.
 */
export async function autoSuggestBacklog(projectKey: string, fresh: CommitRecord[]): Promise<{ attempted: number; succeeded: number; failed: number }> {
  let stored: CommitRecord[] = [];
  try {
    stored = (await listByProject(projectKey, needsSuggestions, undefined, AUTO_SUGGEST_CAP * 2)).records;
  } catch {
    log('auto_suggest_backlog_unavailable');
  }
  const byKey = new Map(stored.map((r) => [keyOf(r), r]));
  for (const r of fresh) byKey.set(keyOf(r), r);
  return autoSuggestNewest([...byKey.values()]);
}

/** Newest open untracked records that have no cached suggestions yet, capped. */
export function pickForAutoSuggest(records: CommitRecord[]): CommitRecord[] {
  return records
    .filter(needsSuggestions)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, AUTO_SUGGEST_CAP);
}

/**
 * Runs suggestForCommit for the newest untracked records of a scan job, three at a time.
 * Every failure is logged and swallowed. Returns counts for logging and tests.
 */
export async function autoSuggestNewest(records: CommitRecord[]): Promise<{ attempted: number; succeeded: number; failed: number }> {
  const picked = pickForAutoSuggest(records);
  const counts = { attempted: picked.length, succeeded: 0, failed: 0 };
  if (picked.length === 0) return counts;
  try {
    // One storage sweep shared by every commit in this job.
    const siblings = await loadSiblings(picked[0].projectKey).catch(() => undefined);
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < picked.length) {
        const record = picked[next++];
        try {
          await suggestForCommit(record, { siblings });
          counts.succeeded++;
        } catch (err) {
          counts.failed++;
          log('auto_suggest_failed', { code: (err as { code?: unknown })?.code === undefined ? 'unexpected' : String((err as { code: unknown }).code) });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(AUTO_SUGGEST_CONCURRENCY, picked.length) }, worker));
  } catch {
    log('auto_suggest_aborted');
  }
  log('auto_suggest_done', counts);
  return counts;
}
