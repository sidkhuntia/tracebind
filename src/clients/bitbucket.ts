import { fetch } from '@forge/api';
import type { APIResponse } from '@forge/api';
import { bitbucketToken } from '../shared/config';
import { TracebindError } from '../shared/errors';
import type { BbCommit, RepoRef } from '../shared/types';
import { apiError } from './http';

const API_HOST = 'api.bitbucket.org';
const API_BASE = `https://${API_HOST}/2.0`;
const DEFAULT_MAX_COMMITS = 500;
const DEFAULT_DIFF_BYTES = 4096;
const MAX_DIFFSTAT_PATHS = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

const STATUS_FIXES: Record<number, string> = {
  401: 'Check BITBUCKET_TOKEN is an API token with the read:repository:bitbucket scope.',
  403: 'BITBUCKET_TOKEN needs the read:repository:bitbucket scope and access to this workspace.',
  404: 'Check the workspace, repository, branch and commit exist and BITBUCKET_TOKEN can read them.',
};

interface BbCommitDto {
  hash: string;
  message?: string;
  date: string;
  author?: { raw?: string; user?: { display_name?: string } };
  parents?: { hash: string }[];
  links?: { html?: { href?: string } };
}

interface BbPage<T> {
  values?: T[];
  next?: string;
}

interface BbDiffstatDto {
  new?: { path?: string } | null;
  old?: { path?: string } | null;
}

// Bitbucket gives us `next` links in responses. We only follow them if they stay on api.bitbucket.org,
// so the bearer token can never be sent to another host.
function validatedUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new TracebindError('bitbucket_bad_link', 'Bitbucket returned a link Tracebind could not read. Try the scan again.');
  }
  if (url.protocol !== 'https:' || url.hostname !== API_HOST) {
    throw new TracebindError('bitbucket_bad_link', 'Bitbucket returned a link to another host, so Tracebind did not follow it.');
  }
  return url.toString();
}

async function bitbucketGet(pathOrUrl: string): Promise<APIResponse> {
  const target = pathOrUrl.startsWith('/') ? `${API_BASE}${pathOrUrl}` : validatedUrl(pathOrUrl);
  let response: APIResponse;
  try {
    response = await fetch(target, { headers: { Authorization: `Bearer ${bitbucketToken()}`, Accept: 'application/json' } });
  } catch (err) {
    if (err instanceof TracebindError) throw err;
    throw new TracebindError(
      'bitbucket_unreachable',
      `Could not reach Bitbucket. Check permissions.external.fetch.backend includes ${API_HOST} in manifest.yml, then forge deploy and forge install --upgrade.`,
    );
  }
  if (!response.ok) throw apiError('Bitbucket', response.status, STATUS_FIXES[response.status]);
  return response;
}

async function bitbucketJson<T>(pathOrUrl: string): Promise<T> {
  const response = await bitbucketGet(pathOrUrl);
  return (await response.json()) as T;
}

const repoPath = (repo: RepoRef) => `/repositories/${encodeURIComponent(repo.workspace)}/${encodeURIComponent(repo.slug)}`;

function toCommit(dto: BbCommitDto): BbCommit {
  const raw = dto.author?.raw ?? '';
  const email = /<([^>]*)>\s*$/.exec(raw)?.[1]?.trim();
  return {
    hash: dto.hash,
    message: dto.message ?? '',
    date: dto.date,
    authorName: dto.author?.user?.display_name ?? (raw.replace(/\s*<[^>]*>\s*$/, '') || 'Unknown'),
    // Used only to detect agent and bot authors during the scan; never stored.
    ...(email ? { authorEmail: email } : {}),
    parents: (dto.parents ?? []).map((parent) => parent.hash),
    url: dto.links?.html?.href ?? '',
  };
}

export async function listCommits(
  repo: RepoRef,
  opts: { include: string; exclude?: string; sinceDays?: number; max?: number },
): Promise<BbCommit[]> {
  const max = opts.max ?? DEFAULT_MAX_COMMITS;
  const cutoff = opts.sinceDays === undefined ? undefined : Date.now() - opts.sinceDays * DAY_MS;
  const params = new URLSearchParams({ include: opts.include, pagelen: '100' });
  if (opts.exclude) params.set('exclude', opts.exclude);

  const commits: BbCommit[] = [];
  let next: string | undefined = `${repoPath(repo)}/commits?${params.toString()}`;
  while (next && commits.length < max) {
    const page: BbPage<BbCommitDto> = await bitbucketJson<BbPage<BbCommitDto>>(next);
    const parsed = (page.values ?? []).map(toCommit);
    const recent = cutoff === undefined ? parsed : parsed.filter((commit) => Date.parse(commit.date) >= cutoff);
    commits.push(...recent);
    // History is not strictly date-ordered, so only stop once a whole page is older than the cutoff.
    if (parsed.length > 0 && recent.length === 0) break;
    next = page.next;
  }
  return commits.slice(0, max);
}

export async function getDiffstat(repo: RepoRef, hash: string): Promise<string[]> {
  const path = `${repoPath(repo)}/diffstat/${encodeURIComponent(hash)}?pagelen=${MAX_DIFFSTAT_PATHS}`;
  const page = await bitbucketJson<BbPage<BbDiffstatDto>>(path);
  const paths = (page.values ?? []).map((entry) => entry.new?.path ?? entry.old?.path);
  return paths.filter((p): p is string => Boolean(p)).slice(0, MAX_DIFFSTAT_PATHS);
}

export async function getDiff(repo: RepoRef, hash: string, maxBytes: number = DEFAULT_DIFF_BYTES): Promise<string> {
  const response = await bitbucketGet(`${repoPath(repo)}/diff/${encodeURIComponent(hash)}`);
  const bytes = new TextEncoder().encode(await response.text());
  if (bytes.length <= maxBytes) return new TextDecoder().decode(bytes);
  // Cutting mid-character leaves a replacement character at the end; drop it.
  return new TextDecoder().decode(bytes.slice(0, maxBytes)).replace(/�$/, '');
}

export async function getMainBranch(repo: RepoRef): Promise<string> {
  const info = await bitbucketJson<{ mainbranch?: { name?: string } | null }>(repoPath(repo));
  const name = info.mainbranch?.name;
  if (!name) {
    throw new TracebindError('bitbucket_no_mainbranch', `${repo.workspace}/${repo.slug} has no main branch yet. Push a commit to it first.`);
  }
  return name;
}
