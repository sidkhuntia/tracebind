import { describe, expect, it } from 'vitest';
import { describeCommit, toFormFields, toIssueFields, unsupportedMessage } from '../../src/linking/createmeta';
import { TracebindError } from '../../src/shared/errors';
import type { FormField } from '../../src/shared/types';
import { commitPrefill, rawCreateMeta } from './createmeta-fixture';

const fields = toFormFields(rawCreateMeta, commitPrefill);
const byId = (id: string): FormField | undefined => fields.find((f) => f.fieldId === id);
const failure = (run: () => unknown): string => {
  try {
    run();
  } catch (err) {
    return err instanceof TracebindError ? err.userMessage : 'unexpected';
  }
  return 'no error';
};

describe('toFormFields', () => {
  it('skips project, issuetype, reporter, required fields with defaults and optional unsupported fields', () => {
    const ids = fields.map((f) => f.fieldId);
    for (const skipped of ['project', 'issuetype', 'reporter', 'priority', 'assignee', 'customfield_10005']) expect(ids).not.toContain(skipped);
  });

  it('maps each schema to a kind', () => {
    const kinds = Object.fromEntries(fields.map((f) => [f.fieldId, f.kind]));
    expect(kinds).toEqual({
      summary: 'text',
      description: 'paragraph',
      labels: 'labels',
      components: 'multiselect',
      fixVersions: 'multiselect',
      customfield_10001: 'number',
      customfield_10002: 'select',
      duedate: 'date',
      customfield_10003: 'paragraph',
      customfield_10004: 'unsupported',
    });
  });

  it('builds options from id plus name or value', () => {
    expect(byId('components')?.options).toEqual([{ id: '10', label: 'auth' }, { id: '11', label: 'cart' }]);
    expect(byId('customfield_10002')?.options).toEqual([{ id: '30', label: 'Platform' }, { id: '31', label: 'Growth' }]);
  });

  it('keeps required unsupported fields so the form can explain them', () => {
    expect(byId('customfield_10004')).toMatchObject({ kind: 'unsupported', required: true, name: 'Region' });
  });

  it('prefills summary, description and labels from the commit', () => {
    expect(byId('summary')?.defaultValue).toBe('Handle expired session in auth middleware');
    expect(byId('description')?.defaultValue).toBe(
      'Redirect to login instead of looping.\n\nCommit: https://bitbucket.org/ws/shop-api/commits/abc1234def\nFiles:\n- src/auth/session.ts\n- src/auth/middleware.ts',
    );
    expect(byId('labels')?.defaultValue).toEqual(['tracebind']);
  });

  it('trims the summary to 255 characters', () => {
    const long = toFormFields(rawCreateMeta, { ...commitPrefill, message: 'x'.repeat(400) });
    expect((long.find((f) => f.fieldId === 'summary')?.defaultValue as string).length).toBe(255);
  });

  it('does not add a labels field when the project has none', () => {
    const noLabels = toFormFields(rawCreateMeta.filter((f) => (f as { fieldId: string }).fieldId !== 'labels'), commitPrefill);
    expect(noLabels.some((f) => f.fieldId === 'labels')).toBe(false);
  });

  it('accepts fields that use key instead of fieldId', () => {
    expect(toFormFields([{ key: 'summary', name: 'Summary', required: true, schema: { type: 'string' } }], commitPrefill)).toHaveLength(1);
  });
});

describe('describeCommit', () => {
  it('lists at most 20 files', () => {
    const files = Array.from({ length: 25 }, (_, i) => `f${i}.ts`);
    const text = describeCommit({ message: 'subject', url: 'https://u', files });
    expect(text.split('\n').filter((line) => line.startsWith('- f'))).toHaveLength(20);
    expect(text).toContain('- and 5 more');
  });
});

describe('toIssueFields', () => {
  const values = {
    summary: ' Fix session ',
    description: 'Body\n\nCommit: https://bb.test/c',
    labels: 'tracebind, auth backend',
    components: ['10', '11'],
    customfield_10001: '5',
    customfield_10002: '30',
    duedate: '2026-12-31',
  };
  const usable = fields.filter((f) => f.kind !== 'unsupported');

  it('converts every kind to the Jira payload shape', () => {
    const result = toIssueFields(usable, values, 'SHOP', '10001');
    expect(result).toMatchObject({
      project: { key: 'SHOP' },
      issuetype: { id: '10001' },
      summary: 'Fix session',
      labels: ['tracebind', 'auth', 'backend'],
      components: [{ id: '10' }, { id: '11' }],
      customfield_10001: 5,
      customfield_10002: { id: '30' },
      duedate: '2026-12-31',
    });
    expect((result.description as { type: string }).type).toBe('doc');
  });

  it('omits empty optional fields', () => {
    const result = toIssueFields(usable, { summary: 'S', customfield_10002: '31' }, 'SHOP', '1');
    expect(Object.keys(result).sort()).toEqual(['customfield_10002', 'issuetype', 'project', 'summary']);
  });

  it('names a missing required field', () => {
    expect(failure(() => toIssueFields(usable, { summary: 'S' }, 'SHOP', '1'))).toBe('Team is required.');
    expect(failure(() => toIssueFields(usable, { summary: '  ', customfield_10002: '30' }, 'SHOP', '1'))).toBe('Summary is required.');
  });

  it('rejects an unsupported required field with the standard message', () => {
    expect(failure(() => toIssueFields(fields, values, 'SHOP', '1'))).toBe(unsupportedMessage('Region'));
  });

  it('rejects options that are not allowed, bad numbers and bad dates', () => {
    expect(failure(() => toIssueFields(usable, { ...values, customfield_10002: '999' }, 'SHOP', '1'))).toBe('Choose a valid option for Team.');
    expect(failure(() => toIssueFields(usable, { ...values, customfield_10001: 'abc' }, 'SHOP', '1'))).toBe('Story points must be a number.');
    expect(failure(() => toIssueFields(usable, { ...values, duedate: '31/12/2026' }, 'SHOP', '1'))).toBe('Due date must be a date like 2026-12-31.');
  });

  it('ignores submitted values for fields that are not on the form', () => {
    const result = toIssueFields(usable, { ...values, assignee: 'attacker', customfield_99999: 'x' }, 'SHOP', '1');
    expect(result).not.toHaveProperty('assignee');
    expect(result).not.toHaveProperty('customfield_99999');
  });
});
