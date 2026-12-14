import type { BulkLinkResponse, BulkLinkResult, MatchCandidate } from '../../resolvers/types';
import { call } from './hooks';
import { plural } from './format';

export const BULK_CHUNK = 25;

export interface BulkOutcome {
  linked: number;
  failures: Array<{ id: string; error: string }>;
}

export function chunk<T>(items: T[], size: number = BULK_CHUNK): T[][] {
  const groups: T[][] = [];
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
  return groups;
}

// Links the chosen candidates, 25 per request. A request that fails as a whole marks all its items as failed
// and the loop carries on, so one bad chunk never hides the result of the others.
export async function linkInChunks(candidates: MatchCandidate[]): Promise<BulkOutcome> {
  const outcome: BulkOutcome = { linked: 0, failures: [] };
  for (const group of chunk(candidates)) {
    const result = await call<BulkLinkResponse>('bulkLink', { items: group.map((c) => ({ id: c.id, issueKey: c.issueKey })) });
    if (!result.ok) {
      group.forEach((c) => outcome.failures.push({ id: c.id, error: result.error }));
      continue;
    }
    result.data.results.forEach((item: BulkLinkResult) => {
      if (item.ok) outcome.linked += 1;
      else outcome.failures.push({ id: item.id, error: item.error });
    });
  }
  return outcome;
}

// "Linked 9 commits. 1 failed: abc1234: Not open." Failure reasons are listed with the short hash.
export function summarize(outcome: BulkOutcome, hashes: Record<string, string>): string {
  const linked = `Linked ${plural(outcome.linked, 'commit')}.`;
  if (outcome.failures.length === 0) return linked;
  const shown = outcome.failures.slice(0, 3).map((f) => `${hashes[f.id] ?? f.id}: ${f.error}`).join(' ');
  const more = outcome.failures.length > 3 ? ` and ${outcome.failures.length - 3} more.` : '';
  return `${linked} ${outcome.failures.length} failed: ${shown}${more}`;
}
