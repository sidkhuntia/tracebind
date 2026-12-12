export const rawCreateMeta: unknown[] = [
  { fieldId: 'project', name: 'Project', required: true, schema: { type: 'project', system: 'project' } },
  { fieldId: 'issuetype', name: 'Issue Type', required: true, schema: { type: 'issuetype', system: 'issuetype' } },
  { fieldId: 'reporter', name: 'Reporter', required: true, hasDefaultValue: true, schema: { type: 'user', system: 'reporter' } },
  { fieldId: 'summary', name: 'Summary', required: true, schema: { type: 'string', system: 'summary' } },
  { fieldId: 'description', name: 'Description', required: false, schema: { type: 'string', system: 'description' } },
  { fieldId: 'priority', name: 'Priority', required: true, hasDefaultValue: true, schema: { type: 'priority', system: 'priority' }, allowedValues: [{ id: '3', name: 'Medium' }] },
  { fieldId: 'labels', name: 'Labels', required: false, schema: { type: 'array', items: 'string', system: 'labels' } },
  { fieldId: 'components', name: 'Components', required: false, schema: { type: 'array', items: 'component', system: 'components' }, allowedValues: [{ id: '10', name: 'auth' }, { id: '11', name: 'cart' }] },
  { fieldId: 'fixVersions', name: 'Fix versions', required: false, schema: { type: 'array', items: 'version', system: 'fixVersions' }, allowedValues: [{ id: '20', name: 'v1' }] },
  { fieldId: 'customfield_10001', name: 'Story points', required: false, schema: { type: 'number', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:float', customId: 10001 } },
  { fieldId: 'customfield_10002', name: 'Team', required: true, schema: { type: 'option', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:select', customId: 10002 }, allowedValues: [{ id: '30', value: 'Platform' }, { id: '31', value: 'Growth' }] },
  { fieldId: 'duedate', name: 'Due date', required: false, schema: { type: 'date', system: 'duedate' } },
  { fieldId: 'customfield_10003', name: 'Acceptance criteria', required: false, schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea', customId: 10003 } },
  { fieldId: 'customfield_10004', name: 'Region', required: true, schema: { type: 'option-with-child', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:cascadingselect', customId: 10004 }, allowedValues: [{ id: '40', value: 'EU' }] },
  { fieldId: 'customfield_10005', name: 'Sprint', required: false, schema: { type: 'array', items: 'json', custom: 'com.pyxis.greenhopper.jira:gh-sprint', customId: 10005 } },
  { fieldId: 'assignee', name: 'Assignee', required: false, schema: { type: 'user', system: 'assignee' } },
];

export const commitPrefill = {
  message: 'Handle expired session in auth middleware\n\nRedirect to login instead of looping.',
  url: 'https://bitbucket.org/ws/shop-api/commits/abc1234def',
  files: ['src/auth/session.ts', 'src/auth/middleware.ts'],
};
