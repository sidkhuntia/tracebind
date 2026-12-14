import type { CommitRecord } from '../shared/types';
import { extractKeyTokens } from './extract-keys';

export const FLAG_REASON_MAX = 80;

type FlagInput = Pick<CommitRecord, 'status' | 'badKeys' | 'validKeys' | 'keyHint' | 'branch' | 'message' | 'projectKey'>;

const UPPER_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

function clip(text: string): string {
  return text.length <= FLAG_REASON_MAX ? text : `${text.slice(0, FLAG_REASON_MAX - 1)}…`;
}

// Same trailing number as the hint (the hint is built from the bad token's number), else the first bad key.
function pickBadKey(badKeys: string[], keyHint: string | undefined): string {
  const hintNumber = keyHint?.split('-').at(-1);
  return badKeys.find((key) => key.split('-').at(-1) === hintNumber) ?? badKeys[0];
}

function mistypedReason(r: FlagInput): string {
  const bad = pickBadKey(r.badKeys, r.keyHint);
  // classify.ts only sets keyHint for a near-miss or wrong-case token whose corrected key exists in Jira.
  if (r.keyHint) return `“${bad}” isn't a valid key. Did you mean ${r.keyHint}?`;
  // An exact-uppercase key in this project that did not resolve is an issue that does not exist.
  if (UPPER_KEY.test(bad) && bad.startsWith(`${r.projectKey}-`)) return `${bad} doesn't exist in Jira`;
  return `“${bad}” isn't a valid Jira key`;
}

function linkedReason(r: FlagInput): string {
  const inMessage = extractKeyTokens(r.message).some((t) => r.validKeys.includes(`${t.prefix}-${t.number}`));
  return !inMessage && r.branch ? 'Key only appears in the branch name' : 'Has a valid Jira key';
}

/**
 * One short sentence (at most 80 characters) saying why a commit was flagged, mapped from
 * the cases classifyCommit can produce: mistyped (with or without a hint), missing issue,
 * no key at all, and a key found only in the branch name.
 */
export function flagReasonFor(r: FlagInput): string {
  if (r.status === 'mistyped' && r.badKeys.length > 0) return clip(mistypedReason(r));
  if (r.status === 'linked') return linkedReason(r);
  return r.branch ? 'No Jira key in the message or branch' : 'No Jira key in the commit message';
}
