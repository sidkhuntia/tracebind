// STUB: lane 2A replaces this file. Drop on merge.
import { TracebindError } from '../shared/errors';

export interface IssueSummary {
  key: string;
  summary: string;
  status: string;
}

const stub = (): never => {
  throw new TracebindError('not_implemented', 'Jira client is not implemented yet.');
};

export async function listProjectKeys(): Promise<string[]> {
  return stub();
}

export async function bulkFetchIssues(_keys: string[]): Promise<{ found: Map<string, IssueSummary>; missing: string[] }> {
  return stub();
}
