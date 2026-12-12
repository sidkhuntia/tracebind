import type { CommitRow, CommitStatus } from '../shared/types';

export type CommitTab = 'untracked' | 'ignored' | 'resolved';

export interface RepoStatus {
  workspace: string;
  slug: string;
  connectedAt: string;
  lastScanAt?: string;
  lastError?: string;
}

export interface Overview {
  projectKey: string;
  repos: RepoStatus[];
  counts: Partial<Record<CommitStatus, number>>;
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
