import { expect, it } from 'vitest';
import { formatSuggestion } from '../../src/frontend/project-page/format';

it('distinguishes keyword fallback scores from model scores', () => {
  const item = { issueKey: 'SHOP-4', confidence: 81.6, summary: 'Login', reason: 'Session' };
  expect(formatSuggestion(item, 'heuristic')).toBe('SHOP-4 · 82% · Keyword match');
  expect(formatSuggestion(item, 'llm')).toBe('SHOP-4 · 82% · AI match');
});
