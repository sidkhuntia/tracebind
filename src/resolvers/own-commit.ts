import { TracebindError } from '../shared/errors';
import type { CommitRecord } from '../shared/types';
import { getCommitById } from '../storage/commits';
import { projectKeyFrom, type ResolverRequest } from './context';

export async function loadProjectCommit(req: ResolverRequest, id: unknown): Promise<CommitRecord> {
  const projectKey = projectKeyFrom(req);
  if (typeof id !== 'string') throw new TracebindError('invalid_id', 'Missing commit id. Reload the page and try again.');
  const record = await getCommitById(id);
  if (!record) {
    throw new TracebindError('commit_not_found', "Tracebind couldn't find that commit. Reload the page and try again.");
  }
  if (record.projectKey !== projectKey) throw new TracebindError('wrong_project', 'That commit belongs to another project.');
  return record;
}
