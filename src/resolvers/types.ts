import type { CommitRow, WaiveReason } from '../shared/types';

/** Commits whose top cached suggestion is at least this confident count as ready to link. */
export const READY_TO_LINK_CONFIDENCE = 85;

export type CommitTab = 'untracked' | 'ignored' | 'resolved';

export interface RepoStatus {
  workspace: string;
  slug: string;
  connectedAt: string;
  lastScanAt?: string;
  lastError?: string;
  /** Live scan progress for this repo (running is false when idle). */
  scan: ScanProgress;
}

export interface ScanProgress {
  running: boolean;
  processed: number;
  startedAt?: string;
  finishedAt?: string;
}

export interface OverviewCounts {
  /** Open commits without a valid key (mistyped + nokey). */
  untracked: number;
  mistyped: number;
  nokey: number;
  /** Open untracked commits written by an AI agent or bot. */
  aiAuthored: number;
  /** Open untracked commits whose top cached suggestion is at least READY_TO_LINK_CONFIDENCE. */
  readyToLink: number;
}

export interface Overview {
  projectKey: string;
  repos: RepoStatus[];
  counts: OverviewCounts;
  /** True when the project has more commits than the 500-record counting cap; counts are then lower bounds. */
  countsCapped: boolean;
  /** Among linked commits that had cached suggestions: how often the reviewer picked the top suggestion. */
  accuracy: { decided: number; topMatch: number };
  lastScanAt?: string;
  reportSpaceKey?: string;
  isAdmin: boolean;
}

export interface CommitPage {
  rows: CommitRow[];
  nextCursor?: string;
}

export interface RepoInput {
  workspace: string;
  slug: string;
}

export interface ReportInput {
  spaceKey: string;
  parentPageId?: string;
}

/** Payload of ignoreCommit. Both fields are optional; reason defaults to 'other'. */
export interface IgnoreCommitInput {
  id?: unknown;
  reason?: WaiveReason | unknown;
  /** Trimmed, at most 200 characters. */
  note?: string | unknown;
}

export interface BulkLinkInput {
  /** 1 to 25 items. */
  items?: Array<{ id: string; issueKey: string }> | unknown;
}

export type BulkLinkResult = { id: string; ok: true; issueKey: string } | { id: string; ok: false; error: string };

export interface BulkLinkResponse {
  results: BulkLinkResult[];
}

export interface MatchCandidatesInput {
  /** 50 to 100, default 85. */
  minConfidence?: number | unknown;
}

export interface MatchCandidate {
  id: string;
  shortHash: string;
  firstLine: string;
  authorName: string;
  agent?: string;
  issueKey: string;
  summary: string;
  confidence: number;
  reason: string;
  source: 'llm' | 'heuristic';
}
