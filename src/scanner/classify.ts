import type { CommitStatus } from '../shared/types';
import { extractKeyTokens, type KeyToken } from './extract-keys';

export interface ClassifyInput {
  message: string;
  branch?: string;
  parents: string[];
}

export interface IssueLookup {
  found: Map<string, unknown>;
  missing: string[];
}

export interface Classification {
  status: CommitStatus;
  validKeys: string[];
  badKeys: string[];
  keyHint?: string;
}

export type ClassifyResult = Classification | { skip: 'merge' };

type TokenMatch =
  | { kind: 'known'; projectKey: string }
  | { kind: 'near'; projectKeys: string[] }
  | { kind: 'noise' };

// Optimal string alignment: insert, delete, substitute, or swap two adjacent characters.
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

function matchToken(token: KeyToken, projectKeys: string[]): TokenMatch {
  if (projectKeys.includes(token.prefix)) return { kind: 'known', projectKey: token.prefix };
  const near = projectKeys.filter((key) => editDistance(token.prefix, key) === 1);
  return near.length > 0 ? { kind: 'near', projectKeys: near } : { kind: 'noise' };
}

function tokensFor(input: ClassifyInput): KeyToken[] {
  return extractKeyTokens(`${input.message}\n${input.branch ?? ''}`);
}

function normalizeKeys(projectKeys: string[]): string[] {
  return projectKeys.map((key) => key.toUpperCase());
}

export function collectLookupKeys(inputs: ClassifyInput[], projectKeys: string[]): string[] {
  const known = normalizeKeys(projectKeys);
  const keys = new Set<string>();
  for (const input of inputs) {
    if (input.parents.length > 1) continue;
    for (const token of tokensFor(input)) {
      const match = matchToken(token, known);
      if (match.kind === 'known') keys.add(`${match.projectKey}-${token.number}`);
      if (match.kind === 'near') match.projectKeys.forEach((key) => keys.add(`${key}-${token.number}`));
    }
  }
  return [...keys];
}

function pickHint(candidates: string[], issues: IssueLookup): string | undefined {
  return candidates.find((key) => issues.found.has(key));
}

export function classifyCommit(input: ClassifyInput, projectKeys: string[], issues: IssueLookup): ClassifyResult {
  if (input.parents.length > 1) return { skip: 'merge' };
  const known = normalizeKeys(projectKeys);
  const validKeys: string[] = [];
  const badKeys: string[] = [];
  let keyHint: string | undefined;

  for (const token of tokensFor(input)) {
    const match = matchToken(token, known);
    if (match.kind === 'noise') continue;
    if (match.kind === 'known' && token.exactUpper) {
      const key = `${match.projectKey}-${token.number}`;
      const bucket = issues.found.has(key) ? validKeys : badKeys;
      if (!bucket.includes(key)) bucket.push(key);
      continue;
    }
    if (!badKeys.includes(token.raw)) badKeys.push(token.raw);
    const candidates = (match.kind === 'known' ? [match.projectKey] : match.projectKeys).map((p) => `${p}-${token.number}`);
    keyHint ??= pickHint(candidates, issues);
  }

  const status: CommitStatus = validKeys.length > 0 ? 'linked' : badKeys.length > 0 ? 'mistyped' : 'nokey';
  return keyHint ? { status, validKeys, badKeys, keyHint } : { status, validKeys, badKeys };
}
