import { describe, expect, it } from 'vitest';
import { commitKey, commitPrefix, hashPointerKey, repoKey, reportPageKey, safeSegment } from '../../src/storage/keys';

describe('storage keys', () => {
  it('builds the commit key from its parts', () => {
    expect(commitKey('SHOP', 'tracebind-demo', 'shop-api', 'abc1234')).toBe('c:SHOP:tracebind-demo:shop-api:abc1234');
  });

  it('builds a prefix that matches only one project', () => {
    expect(commitPrefix('SHOP')).toBe('c:SHOP:');
    expect(commitKey('SHOPX', 'w', 's', 'h').startsWith(commitPrefix('SHOP'))).toBe(false);
  });

  it('builds pointer, repo and report keys', () => {
    expect(hashPointerKey('abc1234')).toBe('h:abc1234');
    expect(repoKey('ws', 'repo')).toBe('repo:ws:repo');
    expect(reportPageKey('SHOP', '2026-W51')).toBe('report-page:SHOP:2026-W51');
  });

  it('rejects characters outside the KVS key alphabet', () => {
    expect(() => safeSegment('a/b')).toThrow(/storage key/);
    expect(() => safeSegment('user@host')).toThrow(/storage key/);
    expect(() => safeSegment('')).toThrow(/storage key/);
  });

  it('rejects a segment containing the separator', () => {
    expect(() => repoKey('a:b', 'repo')).toThrow(/storage key/);
  });

  it('rejects keys over 500 characters', () => {
    expect(() => hashPointerKey('a'.repeat(500))).toThrow(/500/);
  });
});
