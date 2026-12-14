export type CommitStatus = 'linked' | 'mistyped' | 'nokey';
export type Resolution = 'open' | 'linked' | 'created' | 'ignored';

export interface RepoRef {
  workspace: string;
  slug: string;
}

export interface BbCommit {
  hash: string;
  message: string;
  date: string;
  authorName: string;
  /** Optional: only set when the Bitbucket client exposes the author's email. Used for agent detection. */
  authorEmail?: string;
  parents: string[];
  url: string;
}

/** Why a reviewer waived (ignored) a commit instead of linking it to an issue. */
export type WaiveReason = 'dependency' | 'docs' | 'revert' | 'config' | 'test' | 'other';

/** Human labels for each waive reason, in the order the UI should list them. */
export const WAIVE_REASON_LABELS: Record<WaiveReason, string> = {
  dependency: 'Dependency update',
  docs: 'Docs only',
  revert: 'Revert',
  config: 'Build or config',
  test: 'Tests only',
  other: 'Other',
};

export const WAIVE_REASONS = Object.keys(WAIVE_REASON_LABELS) as WaiveReason[];
export const WAIVE_NOTE_MAX = 200;

export interface CommitRecord {
  projectKey: string;
  repo: RepoRef;
  hash: string;
  shortHash: string;
  message: string;
  authorName: string;
  date: string;
  url: string;
  branch?: string;
  files: string[];
  status: CommitStatus;
  validKeys: string[];
  badKeys: string[];
  keyHint?: string;
  /** Display name of the AI coding agent or bot that wrote the commit (see detectAgent). Absent for humans. */
  agent?: string;
  resolution: Resolution;
  resolvedIssueKey?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  /** Set only while resolution is 'ignored'. */
  waiveReason?: WaiveReason;
  waiveNote?: string;
  suggestions?: SuggestionSet;
  scannedAt: string;
}

export interface Suggestion {
  issueKey: string;
  summary: string;
  confidence: number;
  reason: string;
}

export interface SuggestionSet {
  items: Suggestion[];
  source: 'llm' | 'heuristic';
  createdAt: string;
}

export interface ScanJob {
  repo: RepoRef;
  include: string;
  exclude?: string;
  branch?: string;
  sinceDays?: number;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface CommitRow {
  id: string;
  shortHash: string;
  url: string;
  firstLine: string;
  authorName: string;
  date: string;
  status: CommitStatus;
  badKeys: string[];
  keyHint?: string;
  /** Short sentence (80 chars max) saying why this commit is flagged. Always set by toCommitRow. */
  flagReason?: string;
  /** Best cached suggestion, with its confidence (0-100) and reason. */
  topSuggestion?: Suggestion;
  suggestionSource?: SuggestionSet['source'];
  /** How many suggestions are cached; absent when none have been computed yet. */
  suggestionCount?: number;
  /** AI agent or bot that wrote the commit, e.g. "Claude Code". Absent for humans. */
  agent?: string;
  resolution: Resolution;
  resolvedIssueKey?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  waiveReason?: WaiveReason;
  waiveNote?: string;
  repo: string;
}

export interface FormField {
  fieldId: string;
  name: string;
  required: boolean;
  kind: 'text' | 'paragraph' | 'number' | 'select' | 'multiselect' | 'labels' | 'date' | 'unsupported';
  options?: { id: string; label: string }[];
  defaultValue?: string | string[];
}
