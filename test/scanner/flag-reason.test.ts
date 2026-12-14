import { describe, expect, it } from 'vitest';
import { classifyCommit } from '../../src/scanner/classify';
import { FLAG_REASON_MAX, flagReasonFor } from '../../src/scanner/flag-reason';
import type { CommitRecord } from '../../src/shared/types';

const base = { projectKey: 'SHOP', message: 'm', validKeys: [], badKeys: [] } as const;
const reason = (over: Partial<CommitRecord>) =>
  flagReasonFor({ ...base, status: 'nokey', ...over } as Pick<CommitRecord, 'status' | 'badKeys' | 'validKeys' | 'keyHint' | 'branch' | 'message' | 'projectKey'>);

describe('flagReasonFor', () => {
  it('nokey: mentions the branch only when one was scanned', () => {
    expect(reason({ status: 'nokey', branch: 'feature/x' })).toBe('No Jira key in the message or branch');
    expect(reason({ status: 'nokey' })).toBe('No Jira key in the commit message');
  });

  it('mistyped with a hint suggests the corrected key', () => {
    expect(reason({ status: 'mistyped', badKeys: ['shop-3'], keyHint: 'SHOP-3' })).toBe('“shop-3” isn\'t a valid key. Did you mean SHOP-3?');
  });

  it('mistyped near-miss prefix with a hint', () => {
    expect(reason({ status: 'mistyped', badKeys: ['SHAP-3'], keyHint: 'SHOP-3' })).toContain('Did you mean SHOP-3?');
  });

  it('picks the bad key that matches the hint when several are present', () => {
    expect(reason({ status: 'mistyped', badKeys: ['shop-9', 'shop-3'], keyHint: 'SHOP-3' })).toContain('“shop-3”');
  });

  it('exact key in this project that Jira does not know', () => {
    expect(reason({ status: 'mistyped', badKeys: ['SHOP-99'] })).toBe("SHOP-99 doesn't exist in Jira");
  });

  it('wrong-case or near-miss key with no hint', () => {
    expect(reason({ status: 'mistyped', badKeys: ['shop-99'] })).toBe('“shop-99” isn\'t a valid Jira key');
    expect(reason({ status: 'mistyped', badKeys: ['SHAP-99'] })).toBe('“SHAP-99” isn\'t a valid Jira key');
  });

  it('linked: key only in the branch name', () => {
    expect(reason({ status: 'linked', validKeys: ['SHOP-3'], branch: 'SHOP-3-fix', message: 'fix thing' })).toBe('Key only appears in the branch name');
    expect(reason({ status: 'linked', validKeys: ['SHOP-3'], branch: 'SHOP-3-fix', message: 'SHOP-3 fix thing' })).toBe('Has a valid Jira key');
    expect(reason({ status: 'linked', validKeys: ['SHOP-3'], message: 'SHOP-3 fix' })).toBe('Has a valid Jira key');
  });

  it('never exceeds the length limit', () => {
    const long = `shop-${'9'.repeat(6)}`;
    expect(reason({ status: 'mistyped', badKeys: [`${long}`], keyHint: 'SHOP-999999' }).length).toBeLessThanOrEqual(FLAG_REASON_MAX);
    expect(reason({ status: 'mistyped', badKeys: ['A'.repeat(90) + '-1'] }).length).toBeLessThanOrEqual(FLAG_REASON_MAX);
  });

  describe('against real classifier output', () => {
    const issues = { found: new Map([['SHOP-3', {}]]), missing: ['SHOP-99'] };
    const run = (message: string, branch?: string) => {
      const cls = classifyCommit({ message, branch, parents: ['p'] }, ['SHOP'], issues);
      if ('skip' in cls) throw new Error('unexpected merge');
      return flagReasonFor({ ...cls, message, branch, projectKey: 'SHOP' });
    };

    it('covers each classifier outcome', () => {
      expect(run('shop-3 tweak')).toBe('“shop-3” isn\'t a valid key. Did you mean SHOP-3?');
      expect(run('SHOP-99 tweak')).toBe("SHOP-99 doesn't exist in Jira");
      expect(run('no key here', 'main')).toBe('No Jira key in the message or branch');
      expect(run('tweak', 'SHOP-3-tweak')).toBe('Key only appears in the branch name');
    });
  });
});
