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
  parents: string[];
  url: string;
}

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
  resolution: Resolution;
  resolvedIssueKey?: string;
  resolvedBy?: string;
  resolvedAt?: string;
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
  topSuggestion?: Suggestion;
  suggestionSource?: SuggestionSet['source'];
  resolution: Resolution;
  resolvedIssueKey?: string;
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
