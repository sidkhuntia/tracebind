import { describe, expect, it } from 'vitest';
import { extractKeyTokens } from '../../src/scanner/extract-keys';

describe('extractKeyTokens', () => {
  it('returns raw, upper prefix, number and case flag', () => {
    expect(extractKeyTokens('fix shop-3 and SHOP-12')).toEqual([
      { raw: 'shop-3', prefix: 'SHOP', number: 3, exactUpper: false },
      { raw: 'SHOP-12', prefix: 'SHOP', number: 12, exactUpper: true },
    ]);
  });

  it('flags mixed case as not exactUpper', () => {
    expect(extractKeyTokens('Shop-3')[0]).toMatchObject({ prefix: 'SHOP', exactUpper: false });
  });

  it('ignores text with no key-shaped token', () => {
    expect(extractKeyTokens('SHOP- and SHOP 12 and X-1')).toEqual([]);
  });

  it('ignores numbers longer than six digits', () => {
    expect(extractKeyTokens('SHOP-1234567')).toEqual([]);
  });

  it('finds keys next to punctuation and slashes', () => {
    const raws = extractKeyTokens('[SHOP-1]: feature/OPS-2-add-thing').map((t) => t.raw);
    expect(raws).toEqual(['SHOP-1', 'OPS-2']);
  });
});
