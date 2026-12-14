import { describe, expect, it } from 'vitest';
import { buildReport } from '../../src/report/build-report';
import type { CommitRecord } from '../../src/shared/types';

function rec(over: Partial<CommitRecord> = {}): CommitRecord {
  return {
    projectKey: 'SHOP', repo: { workspace: 'acme', slug: 'web' }, hash: 'a'.repeat(40), shortHash: 'aaaaaaa',
    message: 'Fix login\n\nbody', authorName: 'Ann', date: '2026-12-10T10:00:00Z', url: 'https://bitbucket.org/acme/web/commits/aaa',
    files: [], status: 'nokey', validKeys: [], badKeys: [], resolution: 'open', scannedAt: '2026-12-11T00:00:00Z', ...over,
  };
}

const build = (records: CommitRecord[], siteUrl?: string) => buildReport({ projectKey: 'SHOP', records, weekOf: '2026-12-14', siteUrl });

describe('buildReport', () => {
  it('builds the title', () => {
    expect(build([]).title).toBe('Tracebind: untracked work in SHOP, week of 2026-12-14');
  });

  it('renders the empty state', () => {
    const { storageXhtml } = build([]);
    expect(storageXhtml).toContain('No untracked commits this week.');
    expect(storageXhtml).toContain('0 no key, 0 mistyped');
    expect(storageXhtml).not.toContain('<table>');
    expect(storageXhtml).toContain('Link or ticket these in Jira → SHOP → Apps → Tracebind.');
  });

  it('groups by repo with counts, newest first', () => {
    const { storageXhtml: x } = build([
      rec({ shortHash: 'old1111', date: '2026-12-01T00:00:00Z' }),
      rec({ shortHash: 'new2222', date: '2026-12-11T00:00:00Z' }),
      rec({ shortHash: 'bad3333', status: 'mistyped', badKeys: ['SHPO-1'], keyHint: 'SHOP-1', repo: { workspace: 'acme', slug: 'api' } }),
    ]);
    expect(x).toContain('3 (2 no key, 1 mistyped) across 2 repos');
    expect(x).toContain('<h2>acme/web</h2>');
    expect(x).toContain('<h2>acme/api</h2>');
    expect(x.indexOf('new2222')).toBeLessThan(x.indexOf('old1111'));
    expect(x).toContain('Mistyped: SHPO-1 (did you mean SHOP-1?)');
    expect(x).toContain('<td>No key</td>');
    expect(x).toContain('<td>2026-12-11</td>');
  });

  it('shows the top suggestion or a dash', () => {
    const suggestions = { items: [{ issueKey: 'SHOP-4', summary: 's', confidence: 82, reason: 'r' }], source: 'heuristic' as const, createdAt: '' };
    expect(build([rec({ suggestions })]).storageXhtml).toContain('<td>SHOP-4 (82%)</td>');
    expect(build([rec()]).storageXhtml).toContain('<td>—</td>');
  });

  it('caps rows at 100 per repo', () => {
    const many = Array.from({ length: 105 }, (_, i) => rec({ shortHash: `h${i}`.padEnd(7, '0') }));
    const x = build(many).storageXhtml;
    expect(x.match(/<tr><td>/g)).toHaveLength(100);
    expect(x).toContain('and 5 more');
  });

  it('escapes all text and attributes', () => {
    const x = build([rec({
      message: `<script>alert("x")</script> & 'q'`, authorName: '<b>"Bob"</b>', shortHash: '<i>',
      url: 'https://e.com/?a=1&b="2"', repo: { workspace: 'a<b', slug: "c'd" },
    })]).storageXhtml;
    expect(x).not.toContain('<script>');
    expect(x).not.toContain('<b>');
    expect(x).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;');
    expect(x).toContain('&lt;b&gt;&quot;Bob&quot;&lt;/b&gt;');
    expect(x).toContain('<h2>a&lt;b/c&#39;d</h2>');
    expect(x).toContain('href="https://e.com/?a=1&amp;b=%222%22"');
  });

  it('rejects non-http urls', () => {
    const x = build([rec({ url: 'javascript:alert(1)' })]).storageXhtml;
    expect(x).not.toContain('javascript:');
    expect(x).not.toContain('href=');
    expect(x).toContain('aaaaaaa');
  });

  it('links the project when a site url is given', () => {
    expect(build([], 'https://x.atlassian.net/').storageXhtml).toContain('<a href="https://x.atlassian.net/browse/SHOP">SHOP</a> → Apps');
    expect(build([], 'javascript:1').storageXhtml).not.toContain('href=');
  });
});

describe('buildReport: waived section', () => {
  const waived = (over: Partial<CommitRecord> = {}) =>
    rec({ resolution: 'ignored', waiveReason: 'dependency', waiveNote: 'bump <lodash>', resolvedAt: '2026-12-15T00:00:00Z', ...over });

  it('omits the section and the linked line when nothing is provided', () => {
    const { storageXhtml } = build([]);
    expect(storageXhtml).not.toContain('Waived with a reason');
    expect(storageXhtml).not.toContain('Linked this week');
  });

  it('lists commit, reason label and escaped note', () => {
    const { storageXhtml } = buildReport({ projectKey: 'SHOP', records: [], weekOf: '2026-12-14', waived: [waived()], linkedThisWeek: 0 });
    expect(storageXhtml).toContain('<h2>Waived with a reason</h2>');
    expect(storageXhtml).toContain('Dependency update');
    expect(storageXhtml).toContain('bump &lt;lodash&gt;');
    expect(storageXhtml).toContain('Linked this week: 0.');
  });

  it('falls back to Other and a dash for legacy waives without a reason', () => {
    const legacy = waived({ waiveReason: undefined, waiveNote: undefined });
    const { storageXhtml } = buildReport({ projectKey: 'SHOP', records: [], weekOf: '2026-12-14', waived: [legacy] });
    expect(storageXhtml).toContain('<td>Other</td><td>—</td>');
  });
});

