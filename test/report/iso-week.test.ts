import { describe, expect, it } from 'vitest';
import { isoWeekKey, weekStart } from '../../src/report/iso-week';

const d = (s: string) => new Date(`${s}T12:00:00Z`);

describe('iso week', () => {
  it.each([
    ['2026-12-12', '2026-W50', '2026-12-07'],
    ['2026-12-14', '2026-W51', '2026-12-14'],
    ['2026-12-31', '2026-W53', '2026-12-28'],
    ['2027-01-01', '2026-W53', '2026-12-28'],
    ['2027-01-04', '2027-W01', '2027-01-04'],
    ['2020-12-31', '2020-W53', '2020-12-28'],
    ['2021-01-03', '2020-W53', '2020-12-28'],
    ['2024-12-30', '2025-W01', '2024-12-30'],
    ['2026-12-20', '2026-W51', '2026-12-14'],
  ])('%s -> %s, starts %s', (day, key, start) => {
    expect(isoWeekKey(d(day))).toBe(key);
    expect(weekStart(d(day))).toBe(start);
  });

  it('uses UTC', () => {
    expect(isoWeekKey(new Date('2026-12-13T23:59:59Z'))).toBe('2026-W50');
  });
});
