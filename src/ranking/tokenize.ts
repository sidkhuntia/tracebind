const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'onto', 'that', 'this', 'these', 'those', 'are', 'was', 'were',
  'been', 'being', 'has', 'have', 'had', 'not', 'but', 'its', 'can', 'will', 'all', 'any', 'our', 'out', 'off',
  'about', 'when', 'where', 'what', 'which', 'who', 'how', 'also', 'than', 'then', 'now', 'new', 'use', 'used',
  'using', 'via', 'per', 'should', 'would', 'could', 'make', 'made', 'get', 'set', 'more', 'some', 'only',
  'fix', 'fixes', 'fixed', 'add', 'adds', 'added', 'adding', 'update', 'updates', 'updated', 'updating',
  'wip', 'merge', 'merged', 'branch', 'pull', 'request', 'refactor', 'chore', 'feat', 'feature', 'bug', 'bugfix',
  'hotfix', 'cleanup', 'tidy', 'revert', 'remove', 'removed', 'change', 'changed', 'misc', 'minor', 'commit',
  'src', 'lib', 'dist', 'test', 'spec', 'mock', 'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json', 'md', 'yml',
  'yaml', 'index', 'main', 'app', 'util', 'utils', 'helper', 'helpers', 'common', 'shared', 'type', 'types',
]);

const MIN_LENGTH = 3;

function splitWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

function singularize(word: string): string {
  return word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
}

function normalize(word: string): string | null {
  const lower = word.toLowerCase();
  if (STOPWORDS.has(lower)) return null;
  const singular = singularize(lower);
  if (singular.length < MIN_LENGTH || STOPWORDS.has(singular)) return null;
  return singular;
}

export function tokenize(text: string): string[] {
  const seen = new Set<string>();
  for (const word of splitWords(text)) {
    const token = normalize(word);
    if (token) seen.add(token);
  }
  return [...seen];
}

export function pathTokens(paths: string[]): string[] {
  return tokenize(paths.join('\n'));
}
