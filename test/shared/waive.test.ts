import { describe, expect, it } from 'vitest';
import { WAIVE_REASONS, WAIVE_REASON_LABELS } from '../../src/shared/types';

describe('waive reason labels', () => {
  it('labels every reason in display order', () => {
    expect(WAIVE_REASONS).toEqual(['dependency', 'docs', 'revert', 'config', 'test', 'other']);
    expect(WAIVE_REASONS.map((r) => WAIVE_REASON_LABELS[r])).toEqual([
      'Dependency update', 'Docs only', 'Revert', 'Build or config', 'Tests only', 'Other',
    ]);
  });
});
