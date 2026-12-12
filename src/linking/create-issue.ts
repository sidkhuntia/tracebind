import { createIssue, getCreateMetaFields, getCreateMetaTypes } from '../clients/jira';
import type { IssueTypeMeta } from '../clients/jira';
import { TracebindError } from '../shared/errors';
import type { CommitRecord, FormField } from '../shared/types';
import { commitId, setResolution } from '../storage/commits';
import { toFormFields, toIssueFields } from './createmeta';
import type { CommitPrefill, FormValues } from './createmeta';
import { addCommitLink, reasonOf } from './remote-link';

const ISSUE_TYPE_ID = /^\d+$/;

export interface CreateForm {
  issueTypes: { id: string; name: string }[];
  issueTypeId: string;
  fields: FormField[];
  jiraCreateUrl: string;
}

export interface CreatedTicket { issueKey: string; warning?: string }

export function jiraCreateUrl(projectKey: string, issueTypeId: string, projectId?: string): string {
  if (!projectId) return `/jira/software/projects/${projectKey}/issues`;
  return `/secure/CreateIssue!default.jspa?pid=${encodeURIComponent(projectId)}&issuetype=${encodeURIComponent(issueTypeId)}`;
}

export function pickIssueType(types: IssueTypeMeta[], requestedId?: string): IssueTypeMeta {
  const usable = types.filter((type) => !type.subtask);
  const chosen =
    usable.find((type) => type.id === requestedId) ?? usable.find((type) => type.name.toLowerCase() === 'task') ?? usable[0];
  if (!chosen) {
    throw new TracebindError('no_issue_types', "This project has no issue types Tracebind can create. Create the ticket in Jira instead.");
  }
  return chosen;
}

const prefillOf = (record: CommitRecord): CommitPrefill => ({ message: record.message, url: record.url, files: record.files });

async function loadFormFields(record: CommitRecord, issueTypeId: string): Promise<FormField[]> {
  if (!ISSUE_TYPE_ID.test(issueTypeId)) {
    throw new TracebindError('invalid_issue_type', 'Pick an issue type and try again.');
  }
  const raw = await getCreateMetaFields(record.projectKey, issueTypeId, 'user');
  return toFormFields(raw, prefillOf(record));
}

export async function loadCreateForm(record: CommitRecord, requestedTypeId?: string, projectId?: string): Promise<CreateForm> {
  const types = await getCreateMetaTypes(record.projectKey, 'user');
  const chosen = pickIssueType(types, requestedTypeId);
  const fields = await loadFormFields(record, chosen.id);
  return {
    issueTypes: types.filter((type) => !type.subtask).map(({ id, name }) => ({ id, name })),
    issueTypeId: chosen.id,
    fields,
    jiraCreateUrl: jiraCreateUrl(record.projectKey, chosen.id, projectId),
  };
}

async function linkAfterCreate(record: CommitRecord, issueKey: string): Promise<string | undefined> {
  try {
    await addCommitLink(record, issueKey);
    return undefined;
  } catch (err) {
    return `Created ${issueKey}, but couldn't add the commit link: ${reasonOf(err)}. Use Link in Resolved to retry.`;
  }
}

export async function createTicketFromCommit(
  record: CommitRecord,
  input: { issueTypeId: string; values: FormValues },
  accountId: string,
): Promise<CreatedTicket> {
  const formFields = await loadFormFields(record, input.issueTypeId);
  const fields = toIssueFields(formFields, input.values, record.projectKey, input.issueTypeId);
  const { key } = await createIssue(fields, 'user');
  const warning = await linkAfterCreate(record, key);
  await setResolution(commitId(record.repo, record.hash), 'created', { issueKey: key, accountId });
  return warning ? { issueKey: key, warning } : { issueKey: key };
}
