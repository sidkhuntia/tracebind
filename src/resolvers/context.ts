import { hasProjectAdmin } from '../clients/jira';
import { TracebindError, fail, ok } from '../shared/errors';
import { log } from '../shared/log';
import type { RepoRef, Result } from '../shared/types';

export const ADMIN_ONLY_MESSAGE = 'Only project admins can change Tracebind settings.';

const NAME_PATTERN = /^[A-Za-z0-9_.-]+$/;

export interface ResolverRequest<P = unknown> {
  payload?: P;
  context: {
    accountId?: string;
    extension?: { project?: { key?: string } };
  };
}

export function projectKeyFrom(req: ResolverRequest): string {
  const key = req.context.extension?.project?.key;
  if (!key) {
    throw new TracebindError('no_project', 'Tracebind could not tell which Jira project this is. Open it from a project page.');
  }
  return key;
}

export function accountIdFrom(req: ResolverRequest): string {
  const id = req.context.accountId;
  if (!id) {
    throw new TracebindError('no_user', 'Tracebind could not tell who you are. Reload the page and sign in to Jira.');
  }
  return id;
}

export async function requireAdmin(projectKey: string): Promise<void> {
  if (!(await hasProjectAdmin(projectKey))) throw new TracebindError('not_admin', ADMIN_ONLY_MESSAGE);
}

export function parseRepoInput(payload: unknown): RepoRef {
  const { workspace, slug } = (payload ?? {}) as Partial<Record<'workspace' | 'slug', unknown>>;
  if (typeof workspace !== 'string' || typeof slug !== 'string' || !NAME_PATTERN.test(workspace) || !NAME_PATTERN.test(slug)) {
    throw new TracebindError(
      'invalid_repo',
      'Enter the repository as workspace/repo-slug, using only letters, numbers, dots, dashes and underscores.',
    );
  }
  return { workspace, slug };
}

export function safe<P, T>(fn: (req: ResolverRequest<P>) => Promise<T>): (req: ResolverRequest<P>) => Promise<Result<T>> {
  return async (req) => {
    try {
      return ok(await fn(req));
    } catch (err) {
      log('resolver_failed', { code: err instanceof TracebindError ? err.code : 'unexpected' });
      return fail(err);
    }
  };
}
