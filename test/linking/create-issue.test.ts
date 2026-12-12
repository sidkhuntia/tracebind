import { describe, expect, it, vi } from 'vitest';

vi.mock('@forge/kvs', async () => (await import('../storage/fake-kvs')).kvsModule);
vi.mock('../../src/clients/jira', () => ({ createIssue: vi.fn(), getCreateMetaFields: vi.fn(), getCreateMetaTypes: vi.fn() }));

import { jiraCreateUrl, pickIssueType } from '../../src/linking/create-issue';

const types = [
  { id: '1', name: 'Sub-task', subtask: true },
  { id: '2', name: 'Bug', subtask: false },
  { id: '3', name: 'Task', subtask: false },
];

describe('pickIssueType', () => {
  it('prefers the requested type, then Task, then the first non-subtask', () => {
    expect(pickIssueType(types, '2').id).toBe('2');
    expect(pickIssueType(types).id).toBe('3');
    expect(pickIssueType(types.filter((t) => t.name !== 'Task')).id).toBe('2');
  });

  it('never picks a subtask, even when requested', () => {
    expect(pickIssueType(types, '1').id).toBe('3');
  });

  it('throws when only subtasks exist', () => {
    expect(() => pickIssueType([types[0]])).toThrow(/no issue types/);
  });
});

describe('jiraCreateUrl', () => {
  it('uses the classic create screen when the project id is known', () => {
    expect(jiraCreateUrl('SHOP', '3', '10000')).toBe('/secure/CreateIssue!default.jspa?pid=10000&issuetype=3');
  });

  it('falls back to the project issues page', () => {
    expect(jiraCreateUrl('SHOP', '3')).toBe('/jira/software/projects/SHOP/issues');
  });
});
