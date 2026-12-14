import { describe, expect, it } from 'vitest';
import { filterRows } from '../../src/frontend/project-page/filters';
import { row } from './helpers';

const rows = [
  row('aaaaaaa1', { firstLine: 'Fix checkout total', authorName: 'Priya', status: 'nokey' }),
  row('bbbbbbb2', { firstLine: 'Bump lodash', authorName: 'dependabot', status: 'nokey', agent: 'Dependabot' }),
  row('ccccccc3', { firstLine: 'SHP-9 add cart', authorName: 'Sam', status: 'mistyped', badKeys: ['SHP-9'] }),
];

describe('filterRows', () => {
  it('returns every row for All with an empty search', () => {
    expect(filterRows(rows, 'all', '')).toHaveLength(3);
  });

  it('filters by status', () => {
    expect(filterRows(rows, 'nokey', '').map((r) => r.id)).toEqual(['aaaaaaa1', 'bbbbbbb2']);
    expect(filterRows(rows, 'mistyped', '').map((r) => r.id)).toEqual(['ccccccc3']);
    expect(filterRows(rows, 'agent', '').map((r) => r.id)).toEqual(['bbbbbbb2']);
  });

  it('searches first line, author and hash without caring about case', () => {
    expect(filterRows(rows, 'all', 'CHECKOUT').map((r) => r.id)).toEqual(['aaaaaaa1']);
    expect(filterRows(rows, 'all', 'sam').map((r) => r.id)).toEqual(['ccccccc3']);
    expect(filterRows(rows, 'all', 'bbbbbbb').map((r) => r.id)).toEqual(['bbbbbbb2']);
  });

  it('combines status and search', () => {
    expect(filterRows(rows, 'nokey', 'sam')).toEqual([]);
    expect(filterRows(rows, 'nokey', '  bump ').map((r) => r.id)).toEqual(['bbbbbbb2']);
  });
});
