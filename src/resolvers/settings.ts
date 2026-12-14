import { webTrigger } from '@forge/api';
import { getMainBranch } from '../clients/bitbucket';
import { findSpaceId } from '../clients/confluence';
import { TracebindError } from '../shared/errors';
import { backfillRepos } from '../scanner/backfill';
import {
  connectRepo as saveConnection,
  disconnectRepo as removeConnection,
  getProjectForRepo,
  listConnectedRepos,
  setReportSettings,
} from '../storage/settings';
import { accountIdFrom, parseRepoInput, projectKeyFrom, requireAdmin, type ResolverRequest } from './context';
import type { ReportInput } from './types';

const SPACE_KEY_PATTERN = /^[A-Za-z0-9~_-]+$/;
const PAGE_ID_PATTERN = /^\d+$/;
const WEBHOOK_MODULE_KEY = 'bitbucket-push';

async function assertReachable(fullName: string, repo: { workspace: string; slug: string }): Promise<void> {
  try {
    await getMainBranch(repo);
  } catch (err) {
    // An empty repo is reachable; it just has nothing to scan yet.
    if (err instanceof TracebindError && err.code === 'bitbucket_no_mainbranch') return;
    const reason = err instanceof TracebindError ? err.userMessage : 'Check the name and try again.';
    throw new TracebindError('repo_unreachable', `Tracebind could not read ${fullName} with the configured token. ${reason}`);
  }
}

export async function connectRepo(req: ResolverRequest): Promise<{ queued: number }> {
  const projectKey = projectKeyFrom(req);
  await requireAdmin(projectKey);
  const repo = parseRepoInput(req.payload);
  await assertReachable(`${repo.workspace}/${repo.slug}`, repo);
  await saveConnection(repo, projectKey, accountIdFrom(req));
  // Start the first scan right away. The connection is saved either way; Scan now can retry.
  try {
    return { queued: await backfillRepos([repo]) };
  } catch {
    return { queued: 0 };
  }
}

export async function disconnectRepo(req: ResolverRequest): Promise<Record<string, never>> {
  const projectKey = projectKeyFrom(req);
  await requireAdmin(projectKey);
  const repo = parseRepoInput(req.payload);
  if ((await getProjectForRepo(repo)) !== projectKey) {
    throw new TracebindError('repo_not_connected', `${repo.workspace}/${repo.slug} is not connected to ${projectKey}.`);
  }
  await removeConnection(repo);
  return {};
}

export async function scanNow(req: ResolverRequest): Promise<{ queued: number }> {
  const projectKey = projectKeyFrom(req);
  await requireAdmin(projectKey);
  const connections = await listConnectedRepos(projectKey);
  if (connections.length === 0) {
    throw new TracebindError('no_repos', 'No repositories are connected to this project. Connect one in Settings first.');
  }
  return { queued: await backfillRepos(connections.map((c) => c.repo)) };
}

export async function getWebhookUrl(req: ResolverRequest): Promise<{ url: string }> {
  await requireAdmin(projectKeyFrom(req));
  return { url: await webTrigger.getUrl(WEBHOOK_MODULE_KEY) };
}

export async function saveReportSettings(req: ResolverRequest<Partial<ReportInput>>): Promise<Record<string, never>> {
  const projectKey = projectKeyFrom(req);
  await requireAdmin(projectKey);
  const spaceKey = req.payload?.spaceKey?.trim();
  const parentPageId = req.payload?.parentPageId?.trim() || undefined;
  if (!spaceKey || !SPACE_KEY_PATTERN.test(spaceKey)) {
    throw new TracebindError('invalid_space', 'Enter a Confluence space key, for example ENG.');
  }
  if (parentPageId && !PAGE_ID_PATTERN.test(parentPageId)) {
    throw new TracebindError('invalid_page', 'The parent page ID must be a number. Copy it from the page URL.');
  }
  const spaceId = await findSpaceId(spaceKey);
  await setReportSettings(projectKey, { spaceKey, spaceId, ...(parentPageId ? { parentPageId } : {}) });
  return {};
}
