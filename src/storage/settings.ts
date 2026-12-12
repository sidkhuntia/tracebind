// STUB: lane 2A replaces this file. Drop on merge.
import { TracebindError } from '../shared/errors';
import type { RepoRef } from '../shared/types';

export interface RepoConnection {
  repo: RepoRef;
  projectKey: string;
  connectedBy: string;
  connectedAt: string;
}

export interface ScanState {
  lastHash?: string;
  lastScanAt?: string;
  lastError?: string;
}

const stub = (): never => {
  throw new TracebindError('not_implemented', 'Settings storage is not implemented yet.');
};

export async function listConnectedRepos(_projectKey?: string): Promise<RepoConnection[]> {
  return stub();
}

export async function getProjectForRepo(_repo: RepoRef): Promise<string | undefined> {
  return stub();
}

export async function getScanState(_repo: RepoRef): Promise<ScanState> {
  return stub();
}

export async function setScanState(_repo: RepoRef, _s: ScanState): Promise<void> {
  return stub();
}
