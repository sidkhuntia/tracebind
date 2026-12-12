import { describe, expect, it } from 'vitest';
import { plainTextToAdf } from '../../src/linking/adf';

describe('plainTextToAdf', () => {
  it('splits paragraphs on blank lines and line breaks into hardBreak nodes', () => {
    const doc = plainTextToAdf('first line\nsecond line\n\nnext paragraph');
    expect(doc).toEqual({
      type: 'doc',
      version: 1,
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'first line' }, { type: 'hardBreak' }, { type: 'text', text: 'second line' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'next paragraph' }] },
      ],
    });
  });

  it('adds link marks to http and https urls and keeps trailing punctuation out of them', () => {
    const [paragraph] = plainTextToAdf('See https://bb.test/ws/repo/commits/abc, then http://x.test.').content;
    expect(paragraph.content).toEqual([
      { type: 'text', text: 'See ' },
      { type: 'text', text: 'https://bb.test/ws/repo/commits/abc', marks: [{ type: 'link', attrs: { href: 'https://bb.test/ws/repo/commits/abc' } }] },
      { type: 'text', text: ', then ' },
      { type: 'text', text: 'http://x.test', marks: [{ type: 'link', attrs: { href: 'http://x.test' } }] },
      { type: 'text', text: '.' },
    ]);
  });

  it('normalises windows line endings and never emits empty text nodes', () => {
    const doc = plainTextToAdf('a\r\n\r\nb\r\n');
    expect(doc.content).toHaveLength(2);
    expect(JSON.stringify(doc)).not.toContain('"text":""');
  });

  it('returns an empty document for blank input', () => {
    expect(plainTextToAdf('  \n ').content).toEqual([]);
  });
});
