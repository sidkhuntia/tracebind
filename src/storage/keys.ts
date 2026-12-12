import { TracebindError } from '../shared/errors';

const VALID_KEY = /^[a-zA-Z0-9:._ \-#]+$/;
const MAX_KEY_LENGTH = 500;

export function safeSegment(value: string): string {
  if (!value || !VALID_KEY.test(value) || value.includes(':')) {
    throw new TracebindError('invalid_key', `"${value}" can't be used in a storage key. Use letters, numbers, dots, dashes or underscores.`);
  }
  return value;
}

function build(...segments: string[]): string {
  const key = segments.map(safeSegment).join(':');
  if (key.length > MAX_KEY_LENGTH) {
    throw new TracebindError('invalid_key', 'A storage key is longer than 500 characters.');
  }
  return key;
}

export const commitKey = (projectKey: string, workspace: string, slug: string, hash: string) =>
  build('c', projectKey, workspace, slug, hash);

export const commitPrefix = (projectKey: string) => `${build('c', projectKey)}:`;

export const hashPointerKey = (hash: string) => build('h', hash);

export const repoKey = (workspace: string, slug: string) => build('repo', workspace, slug);

export const scanKey = (workspace: string, slug: string) => build('scan', workspace, slug);

export const reportKey = (projectKey: string) => build('report', projectKey);

export const reportPageKey = (projectKey: string, isoWeek: string) => build('report-page', projectKey, isoWeek);

export const PROJECT_KEYS_CACHE_KEY = 'cache:project-keys';
