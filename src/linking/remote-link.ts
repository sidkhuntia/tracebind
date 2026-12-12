import { createRemoteLink, getIssue } from '../clients/jira';
import type { RemoteLinkBody } from '../clients/jira';
import { TracebindError } from '../shared/errors';
import type { CommitRecord } from '../shared/types';
import { commitId, setResolution } from '../storage/commits';

const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]+-\d+$/;
const MAX_TITLE = 255;

export const firstLineOf = (message: string): string => message.split('\n')[0].trim();

export function normalizeIssueKey(input: string): string {
  const key = input.trim().toUpperCase();
  if (!ISSUE_KEY_PATTERN.test(key)) {
    throw new TracebindError('invalid_issue_key', `"${input.trim()}" is not an issue key. Use the form SHOP-12.`);
  }
  return key;
}

export function remoteLinkBody(record: CommitRecord): RemoteLinkBody {
  const { workspace, slug } = record.repo;
  return {
    globalId: `tracebind:commit:${workspace}/${slug}@${record.hash}`,
    relationship: 'commit',
    application: { type: 'com.atlassian.bitbucket', name: 'Bitbucket' },
    object: {
      url: record.url,
      title: `${record.shortHash} ${firstLineOf(record.message)}`.slice(0, MAX_TITLE),
      summary: `${workspace}/${slug} · ${record.authorName}`,
    },
  };
}

export const reasonOf = (err: unknown): string =>
  (err instanceof TracebindError ? err.userMessage : 'Something went wrong in Jira').replace(/\.+$/, '');

async function requireVisibleIssue(issueKey: string): Promise<void> {
  try {
    await getIssue(issueKey, 'user');
  } catch (err) {
    if (err instanceof TracebindError && (err.code === 'http_404' || err.code === 'http_403')) {
      throw new TracebindError('issue_not_found', `${issueKey} doesn't exist or you can't see it.`);
    }
    throw err;
  }
}

export async function addCommitLink(record: CommitRecord, issueKey: string): Promise<void> {
  await createRemoteLink(issueKey, remoteLinkBody(record), 'user');
}

export async function linkCommitToIssue(record: CommitRecord, rawKey: string, accountId: string): Promise<{ issueKey: string }> {
  const issueKey = normalizeIssueKey(rawKey);
  await requireVisibleIssue(issueKey);
  try {
    await addCommitLink(record, issueKey);
  } catch (err) {
    throw new TracebindError('link_failed', `Couldn't add the commit link to ${issueKey}: ${reasonOf(err)}. The commit was not changed.`);
  }
  // Jira upserts the remote link by globalId. Retrying it for the original
  // ticket should preserve who created that ticket and when.
  if (record.resolution !== 'created' || record.resolvedIssueKey !== issueKey) {
    await setResolution(commitId(record.repo, record.hash), 'linked', { issueKey, accountId });
  }
  return { issueKey };
}
