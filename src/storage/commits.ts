// STUB: lane 2A replaces this file. Drop on merge.
import { TracebindError } from '../shared/errors';
import type { CommitRecord, RepoRef } from '../shared/types';

export function commitId(repo: RepoRef, hash: string): string {
  return `${repo.workspace}:${repo.slug}:${hash}`;
}

export async function saveCommit(_rec: CommitRecord): Promise<void> {
  throw new TracebindError('not_implemented', 'Commit storage is not implemented yet.');
}
