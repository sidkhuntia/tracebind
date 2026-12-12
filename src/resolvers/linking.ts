import { createTicketFromCommit, loadCreateForm } from '../linking/create-issue';
import type { CreateForm, CreatedTicket } from '../linking/create-issue';
import type { FormValues } from '../linking/createmeta';
import { linkCommitToIssue } from '../linking/remote-link';
import { TracebindError } from '../shared/errors';
import { accountIdFrom, type ResolverRequest } from './context';
import { loadProjectCommit } from './own-commit';

interface LinkInput { id?: unknown; issueKey?: unknown }
interface FormInput { id?: unknown; issueTypeId?: unknown }
interface TicketInput { id?: unknown; issueTypeId?: unknown; values?: unknown }
interface ProjectContext { extension?: { project?: { id?: string } } }

const projectIdFrom = (req: ResolverRequest): string | undefined => (req.context as ProjectContext).extension?.project?.id;

function parseValues(raw: unknown): FormValues {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new TracebindError('invalid_values', 'The form values were not valid. Reload the page and try again.');
  }
  const values: FormValues = {};
  for (const [name, value] of Object.entries(raw)) {
    if (typeof value === 'string') values[name] = value;
    else if (Array.isArray(value) && value.every((item) => typeof item === 'string')) values[name] = value as string[];
  }
  return values;
}

export async function linkCommit(req: ResolverRequest<LinkInput>): Promise<{ issueKey: string }> {
  const record = await loadProjectCommit(req, req.payload?.id);
  const issueKey = req.payload?.issueKey;
  if (typeof issueKey !== 'string') throw new TracebindError('invalid_issue_key', 'Choose an issue to link, then try again.');
  return linkCommitToIssue(record, issueKey, accountIdFrom(req));
}

export async function getCreateForm(req: ResolverRequest<FormInput>): Promise<CreateForm> {
  const record = await loadProjectCommit(req, req.payload?.id);
  const typeId = req.payload?.issueTypeId;
  return loadCreateForm(record, typeof typeId === 'string' ? typeId : undefined, projectIdFrom(req));
}

export async function createTicket(req: ResolverRequest<TicketInput>): Promise<CreatedTicket> {
  const record = await loadProjectCommit(req, req.payload?.id);
  const issueTypeId = req.payload?.issueTypeId;
  if (typeof issueTypeId !== 'string') throw new TracebindError('invalid_issue_type', 'Pick an issue type and try again.');
  const values = parseValues(req.payload?.values);
  return createTicketFromCommit(record, { issueTypeId, values }, accountIdFrom(req));
}
