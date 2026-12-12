import { describe, expect, it } from 'vitest';
import { classifyCommit, collectLookupKeys, editDistance, type ClassifyInput } from '../../src/scanner/classify';

const PROJECTS = ['SHOP', 'OPS'];
const FOUND = ['SHOP-1', 'SHOP-3', 'SHOP-7', 'SHOP-12', 'OPS-2'];
const issues = { found: new Map(FOUND.map((key) => [key, { key }])), missing: [] as string[] };

const commit = (message: string, extra: Partial<ClassifyInput> = {}): ClassifyInput => ({
  message,
  parents: ['p1'],
  ...extra,
});

interface Case {
  name: string;
  input: ClassifyInput;
  status: 'linked' | 'mistyped' | 'nokey';
  valid?: string[];
  bad?: string[];
  hint?: string;
}

const CASES: Case[] = [
  { name: 'valid key at start', input: commit('SHOP-1 fix login'), status: 'linked', valid: ['SHOP-1'] },
  { name: 'valid key in brackets', input: commit('[SHOP-12] fix cart'), status: 'linked', valid: ['SHOP-12'] },
  { name: 'several valid keys', input: commit('SHOP-1 SHOP-3 and more'), status: 'linked', valid: ['SHOP-1', 'SHOP-3'] },
  { name: 'keys from two projects', input: commit('SHOP-1 OPS-2'), status: 'linked', valid: ['SHOP-1', 'OPS-2'] },
  { name: 'duplicate key counted once', input: commit('SHOP-1 again SHOP-1'), status: 'linked', valid: ['SHOP-1'] },
  { name: 'lowercase key with existing issue', input: commit('fix shop-3'), status: 'mistyped', bad: ['shop-3'], hint: 'SHOP-3' },
  { name: 'lowercase key with missing issue', input: commit('fix shop-99'), status: 'mistyped', bad: ['shop-99'] },
  { name: 'mixed case key', input: commit('Shop-3 done'), status: 'mistyped', bad: ['Shop-3'], hint: 'SHOP-3' },
  { name: 'lowercase other project', input: commit('ops-2 cleanup'), status: 'mistyped', bad: ['ops-2'], hint: 'OPS-2' },
  { name: 'transposed prefix SHPO', input: commit('SHPO-7 fix'), status: 'mistyped', bad: ['SHPO-7'], hint: 'SHOP-7' },
  { name: 'transposed prefix SOHP', input: commit('SOHP-7 fix'), status: 'mistyped', bad: ['SOHP-7'], hint: 'SHOP-7' },
  { name: 'deleted letter SHP', input: commit('SHP-7 fix'), status: 'mistyped', bad: ['SHP-7'], hint: 'SHOP-7' },
  { name: 'extra letter SHOPP', input: commit('SHOPP-7 fix'), status: 'mistyped', bad: ['SHOPP-7'], hint: 'SHOP-7' },
  { name: 'near prefix, issue missing, no hint', input: commit('SHPO-999 fix'), status: 'mistyped', bad: ['SHPO-999'] },
  { name: 'prefix two edits away is noise', input: commit('SHXX-7 fix'), status: 'nokey' },
  { name: 'missing number', input: commit('SHOP- fix login'), status: 'nokey' },
  { name: 'number without dash', input: commit('SHOP 12 fix login'), status: 'nokey' },
  { name: 'seven digit number', input: commit('SHOP-1234567'), status: 'nokey' },
  { name: 'nonexistent issue', input: commit('SHOP-999 fix'), status: 'mistyped', bad: ['SHOP-999'] },
  { name: 'valid plus nonexistent', input: commit('SHOP-1 and SHOP-999'), status: 'linked', valid: ['SHOP-1'], bad: ['SHOP-999'] },
  { name: 'UTF-8 noise', input: commit('force UTF-8 encoding'), status: 'nokey' },
  { name: 'SHA-256 noise', input: commit('use SHA-256 for hashes'), status: 'nokey' },
  { name: 'ISO-8601 noise', input: commit('parse ISO-8601 dates'), status: 'nokey' },
  { name: 'RFC-7231 noise', input: commit('follow RFC-7231 semantics'), status: 'nokey' },
  { name: 'valid key with noise', input: commit('SHOP-3 switch to UTF-8'), status: 'linked', valid: ['SHOP-3'] },
  { name: 'key only in branch name', input: commit('handle expired session', { branch: 'feature/SHOP-12-session' }), status: 'linked', valid: ['SHOP-12'] },
  { name: 'bad message key, valid branch key', input: commit('shop-3 fix', { branch: 'SHOP-1-fix' }), status: 'linked', valid: ['SHOP-1'], bad: ['shop-3'], hint: 'SHOP-3' },
  { name: 'empty message', input: commit(''), status: 'nokey' },
  { name: 'root commit with no parents', input: commit('SHOP-1 initial', { parents: [] }), status: 'linked', valid: ['SHOP-1'] },
  { name: 'first hint wins', input: commit('shop-3 and shop-7'), status: 'mistyped', bad: ['shop-3', 'shop-7'], hint: 'SHOP-3' },
];

describe('classifyCommit', () => {
  it.each(CASES)('$name', ({ input, status, valid = [], bad = [], hint }) => {
    const result = classifyCommit(input, PROJECTS, issues);
    expect(result).toEqual({ status, validKeys: valid, badKeys: bad, ...(hint ? { keyHint: hint } : {}) });
  });

  it('skips merge commits', () => {
    expect(classifyCommit(commit('Merge SHOP-1', { parents: ['a', 'b'] }), PROJECTS, issues)).toEqual({ skip: 'merge' });
  });

  it('treats project keys case-insensitively', () => {
    const result = classifyCommit(commit('SHOP-1 x'), ['shop'], issues);
    expect(result).toMatchObject({ status: 'linked' });
  });
});

describe('collectLookupKeys', () => {
  it('includes valid keys, lowercase keys and hint candidates once', () => {
    const inputs = [commit('SHOP-1 shop-3'), commit('SHPO-7 SHOP-1'), commit('UTF-8 SHA-256')];
    expect(collectLookupKeys(inputs, PROJECTS).sort()).toEqual(['SHOP-1', 'SHOP-3', 'SHOP-7']);
  });

  it('uses branch names and skips merges', () => {
    const inputs = [commit('x', { branch: 'OPS-2-thing' }), commit('SHOP-1', { parents: ['a', 'b'] })];
    expect(collectLookupKeys(inputs, PROJECTS)).toEqual(['OPS-2']);
  });
});

describe('editDistance', () => {
  it.each([
    ['SHOP', 'SHOP', 0],
    ['SHPO', 'SHOP', 1],
    ['SHP', 'SHOP', 1],
    ['SHOPP', 'SHOP', 1],
    ['SHOX', 'SHOP', 1],
    ['SHXX', 'SHOP', 2],
    ['SHA', 'SHOP', 2],
  ])('%s vs %s is %i', (a, b, expected) => {
    expect(editDistance(a, b)).toBe(expected);
  });
});
