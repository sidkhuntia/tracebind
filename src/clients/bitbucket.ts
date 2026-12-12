// STUB: lane 2A replaces this file. Drop on merge.
import { TracebindError } from '../shared/errors';
import type { BbCommit, RepoRef } from '../shared/types';

const stub = (): never => {
  throw new TracebindError('not_implemented', 'Bitbucket client is not implemented yet.');
};

export async function listCommits(
  _repo: RepoRef,
  _opts: { include: string; exclude?: string; sinceDays?: number; max?: number },
): Promise<BbCommit[]> {
  return stub();
}

export async function getDiffstat(_repo: RepoRef, _hash: string): Promise<string[]> {
  return stub();
}

export async function getMainBranch(_repo: RepoRef): Promise<string> {
  return stub();
}
