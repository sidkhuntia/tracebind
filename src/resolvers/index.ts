import Resolver from '@forge/resolver';
import { TracebindError, fail, ok } from '../shared/errors';
import type { CommitStatus, RepoRef, Result } from '../shared/types';

export interface Overview {
  projectKey: string;
  repos: RepoRef[];
  counts: Partial<Record<CommitStatus, number>>;
  lastScanAt?: string;
  isAdmin: boolean;
}

interface ProjectContext {
  extension?: { project?: { key?: string } };
}

function projectKeyFrom(context: ProjectContext): string {
  const key = context.extension?.project?.key;
  if (!key) {
    throw new TracebindError('no_project', 'Tracebind could not tell which Jira project this is. Open it from a project page.');
  }
  return key;
}

function getOverview(context: ProjectContext): Result<Overview> {
  try {
    return ok({ projectKey: projectKeyFrom(context), repos: [], counts: {}, lastScanAt: undefined, isAdmin: false });
  } catch (err) {
    return fail(err);
  }
}

const resolver = new Resolver();
resolver.define('getOverview', (req) => getOverview(req.context));

export const handler = resolver.getDefinitions();
