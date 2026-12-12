import { describe, expect, it } from 'vitest';
import { buildPlan, countByCategory } from '../../scripts/lib/plan';
import { sharedTokens } from '../../scripts/lib/tokens';
import { COMMITS, EXPECTED_COUNTS, ISSUES, placeholderKeyMap, resolveMessage } from '../../scripts/seed-data';

const now = new Date('2026-12-12T12:00:00Z');
const keys = placeholderKeyMap();

describe('seed data', () => {
  it('has 15 issues and exactly 40 commits with the documented counts', () => {
    expect(ISSUES).toHaveLength(15);
    expect(COMMITS).toHaveLength(40);
    expect(countByCategory(COMMITS)).toEqual(EXPECTED_COUNTS);
    expect(Object.values(EXPECTED_COUNTS).reduce((a, b) => a + b, 0)).toBe(40);
  });

  it('resolves every placeholder', () => {
    const plan = buildPlan(keys, now);
    for (const c of plan) {
      expect(c.message).not.toMatch(/[{}]/);
      expect(c.branch ?? '').not.toMatch(/[{}]/);
    }
    expect(plan.find((c) => c.category === 'branch-only')?.branch).toBe('feature/SHOP-12-audit-log');
  });

  it('fails clearly when a key is missing', () => {
    expect(() => resolveMessage('{KEY:3} x', {})).toThrow('Run pnpm seed:jira first');
  });

  it('keeps category shapes', () => {
    const plan = buildPlan(keys, now);
    const by = (cat: string) => plan.filter((c) => c.category === cat);
    expect(by('linked').every((c) => /\bSHOP-\d+\b/.test(c.message))).toBe(true);
    expect(by('lowercase').every((c) => /\bshop-\d+\b/.test(c.message))).toBe(true);
    expect(by('transposed').every((c) => /\b(SHPO|SOHP|HSOP)-\d+\b/.test(c.message))).toBe(true);
    expect(by('nonexistent').every((c) => /SHOP-(999|404)/.test(c.message))).toBe(true);
    expect(by('nokey').every((c) => !/[A-Za-z]+-\d+/.test(c.message))).toBe(true);
    expect(by('branch-only')[0]?.message).not.toMatch(/-\d/);
  });

  it('ties every nokey commit to its issue by words', () => {
    const nokey = COMMITS.filter((c) => c.category === 'nokey');
    expect(nokey).toHaveLength(12);
    for (const c of nokey) {
      const issue = ISSUES.find((i) => i.index === c.expectedIssue);
      expect(issue, c.message).toBeDefined();
      const target = `${issue!.summary} ${issue!.labels.join(' ')}`;
      expect(sharedTokens(c.message, target).length, c.message).toBeGreaterThanOrEqual(2);
      expect(sharedTokens(c.files.map((f) => f.path).join(' '), target).length, c.message).toBeGreaterThanOrEqual(1);
    }
  });

  it('keeps dates in range, authors fake, and order monotonic', () => {
    const plan = buildPlan(keys, now);
    for (let i = 1; i < plan.length; i++) {
      expect(plan[i]!.date.getTime()).toBeGreaterThanOrEqual(plan[i - 1]!.date.getTime());
    }
    expect(plan.every((c) => c.date <= now)).toBe(true);
    expect(COMMITS.every((c) => c.daysAgo >= 0 && c.daysAgo <= 21)).toBe(true);
    expect(new Set(COMMITS.map((c) => c.author.email)).size).toBe(3);
    expect(COMMITS.every((c) => c.author.email.endsWith('@example.com'))).toBe(true);
  });

  it('keeps each branch contiguous so merges cannot conflict', () => {
    const plan = buildPlan(keys, now);
    for (const branch of new Set(plan.flatMap((c) => (c.branch ? [c.branch] : [])))) {
      const idx = plan.flatMap((c, i) => (c.branch === branch ? [i] : []));
      expect(idx[idx.length - 1]! - idx[0]! + 1, branch).toBe(idx.length);
      expect(plan.filter((c) => c.branch === branch && c.lastOnBranch)).toHaveLength(1);
    }
  });
});
