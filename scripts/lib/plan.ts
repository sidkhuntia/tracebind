import {
  COMMITS,
  fileContent,
  resolveMessage,
  type Category,
  type KeyMap,
  type SeedAuthor,
  type SeedCommit,
} from '../seed-data';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export interface PlannedFile {
  path: string;
  content: string;
  append: boolean;
}

export interface PlannedCommit {
  order: number;
  date: Date;
  branch?: string;
  category: Category;
  message: string;
  files: PlannedFile[];
  author: SeedAuthor;
  lastOnBranch: boolean;
  expectedIssue?: number;
}

export function commitDate(c: SeedCommit, now: Date): Date {
  return new Date(now.getTime() - c.daysAgo * DAY_MS - (18 - c.hour) * HOUR_MS);
}

function chronological(commits: SeedCommit[]): SeedCommit[] {
  return commits
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.daysAgo - a.c.daysAgo || a.c.hour - b.c.hour || a.i - b.i)
    .map(({ c }) => c);
}

export function buildPlan(keys: KeyMap, now: Date, commits = COMMITS): PlannedCommit[] {
  const sorted = chronological(commits);
  const lastIndex = new Map<string, number>();
  sorted.forEach((c, i) => c.branch && lastIndex.set(resolveMessage(c.branch, keys), i));
  return sorted.map((c, i) => {
    const branch = c.branch ? resolveMessage(c.branch, keys) : undefined;
    return {
      order: i + 1,
      date: commitDate(c, now),
      ...(branch ? { branch } : {}),
      category: c.category,
      message: resolveMessage(c.message, keys),
      files: c.files.map((file) => ({
        path: file.path,
        content: fileContent(file.path, i + 1),
        append: file.append ?? false,
      })),
      author: c.author,
      lastOnBranch: branch !== undefined && lastIndex.get(branch) === i,
      ...(c.expectedIssue ? { expectedIssue: c.expectedIssue } : {}),
    };
  });
}

export function countByCategory(plan: { category: Category }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const c of plan) counts[c.category] = (counts[c.category] ?? 0) + 1;
  return counts;
}

export function formatTable(plan: PlannedCommit[]): string {
  const rows = plan.map((c) =>
    [
      c.date.toISOString().slice(0, 16).replace('T', ' '),
      c.branch ?? 'main',
      c.category,
      c.message,
      c.files.map((f) => f.path).join(', '),
    ].join(' | '),
  );
  return ['date | branch | category | message | files', ...rows].join('\n');
}
