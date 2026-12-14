import type { CommitRow } from '../../shared/types';

export type StatusFilter = 'all' | 'nokey' | 'mistyped' | 'agent';

export const STATUS_FILTER_OPTIONS: Array<{ label: string; value: StatusFilter }> = [
  { label: 'All statuses', value: 'all' },
  { label: 'No key', value: 'nokey' },
  { label: 'Mistyped', value: 'mistyped' },
  { label: 'Written by an agent', value: 'agent' },
];

function matchesStatus(row: CommitRow, status: StatusFilter): boolean {
  if (status === 'agent') return Boolean(row.agent);
  return status === 'all' || row.status === status;
}

// Filters the rows that are already loaded. Search looks at the first line, author and hash.
export function filterRows(rows: CommitRow[], status: StatusFilter, query: string): CommitRow[] {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (!matchesStatus(row, status)) return false;
    if (!needle) return true;
    return [row.firstLine, row.authorName, row.shortHash].some((text) => text.toLowerCase().includes(needle));
  });
}
