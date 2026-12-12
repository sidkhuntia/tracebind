import { describe, expect, it } from 'vitest';
import { heuristicSuggestions, scoreCandidates, shortlist } from '../../src/ranking/heuristic';
import { ISSUES, NOKEY_COMMITS, NOW } from '../fixtures/ranking/shop';

describe('scoreCandidates', () => {
  it('ranks the intended issue first for at least 10 of 12 no-key commits', () => {
    const misses = NOKEY_COMMITS.filter((commit) => {
      const [top] = scoreCandidates(commit, ISSUES, NOW);
      return top?.candidate.key !== commit.expected;
    });
    expect(NOKEY_COMMITS).toHaveLength(12);
    expect(NOKEY_COMMITS.length - misses.length).toBeGreaterThanOrEqual(10);
  });

  it('lets keyHint dominate message overlap', () => {
    const commit = { message: 'Handle out of stock items', files: [] };
    expect(scoreCandidates(commit, ISSUES, NOW)[0]?.candidate.key).toBe('SHOP-1');
    const hinted = scoreCandidates({ ...commit, keyHint: 'SHOP-5' }, ISSUES, NOW);
    expect(hinted[0]?.candidate.key).toBe('SHOP-5');
    expect(hinted[0]?.hinted).toBe(true);
  });

  it('gives recent issues a bonus that fades to zero after 30 days', () => {
    const base = { key: 'A-1', summary: 'same words', labels: [], components: [], issueType: 'Task' };
    const fresh = { ...base, key: 'A-1', updated: NOW.toISOString() };
    const stale = { ...base, key: 'A-2', updated: '2026-10-01T00:00:00.000Z' };
    const [first, second] = scoreCandidates({ message: 'nothing', files: [] }, [stale, fresh], NOW);
    expect(first?.candidate.key).toBe('A-1');
    expect(first?.score).toBeCloseTo(1);
    expect(second?.score).toBe(0);
  });

  it('breaks ties by updated desc then key', () => {
    const mk = (key: string, updated: string) => ({
      key,
      summary: 'x',
      labels: [],
      components: [],
      issueType: 'Task',
      updated,
    });
    const old = '2026-01-01T00:00:00.000Z';
    const ranked = scoreCandidates({ message: 'zzz', files: [] }, [mk('B-2', old), mk('A-9', old), mk('C-1', '2026-02-01T00:00:00.000Z')], NOW);
    expect(ranked.map((entry) => entry.candidate.key)).toEqual(['C-1', 'A-9', 'B-2']);
  });
});

describe('shortlist', () => {
  it('keeps the top n candidates', () => {
    const scored = scoreCandidates({ message: 'refund payments', files: [] }, ISSUES, NOW);
    expect(shortlist(scored)).toHaveLength(15);
    expect(shortlist(scored, 4).map((c) => c.key)[0]).toBe(scored[0]?.candidate.key);
    expect(shortlist(scored, 4)).toHaveLength(4);
  });
});

describe('heuristicSuggestions', () => {
  it('scales confidence to the top score, capped at 85, with matching tokens as the reason', () => {
    const [commit] = NOKEY_COMMITS;
    if (!commit) throw new Error('missing fixture');
    const suggestions = heuristicSuggestions(scoreCandidates(commit, ISSUES, NOW));
    expect(suggestions[0]).toMatchObject({ issueKey: 'SHOP-1', confidence: 85 });
    expect(suggestions[0]?.reason.startsWith('Matches: ')).toBe(true);
    expect(suggestions[0]?.reason.length).toBeLessThanOrEqual(120);
    expect(suggestions.length).toBeLessThanOrEqual(3);
    for (const item of suggestions) {
      expect(item.confidence).toBeGreaterThan(0);
      expect(item.confidence).toBeLessThanOrEqual(85);
    }
  });

  it('explains a keyHint match', () => {
    const scored = scoreCandidates({ message: 'zzz', files: [], keyHint: 'SHOP-5' }, ISSUES, NOW);
    expect(heuristicSuggestions(scored)[0]).toMatchObject({ issueKey: 'SHOP-5', reason: 'Likely intended key' });
  });

  it('returns nothing when no candidate matches', () => {
    expect(heuristicSuggestions(scoreCandidates({ message: 'zzz', files: [] }, [], NOW))).toEqual([]);
    const scored = scoreCandidates({ message: 'zzz qqq', files: [] }, ISSUES, NOW);
    expect(heuristicSuggestions(scored)).toEqual([]);
  });
});
