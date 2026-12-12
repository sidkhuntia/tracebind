import React from 'react';
import ForgeReconciler, { Spinner, Stack, Tab, TabList, TabPanel, Tabs, Text } from '@forge/react';
import type { Overview } from '../../resolvers/types';
import { CommitTab } from './CommitTab';
import { ErrorBanner } from './Feedback';
import { useResolver } from './hooks';
import { SettingsTab } from './SettingsTab';

function summaryLine(overview: Overview): string {
  const mistyped = overview.counts.mistyped ?? 0;
  const noKey = overview.counts.nokey ?? 0;
  const untracked = mistyped + noKey;
  if (overview.repos.length === 0) return `${overview.projectKey}: no repositories connected yet.`;
  return `${overview.projectKey}: ${untracked} untracked commits (${mistyped} mistyped, ${noKey} with no key).`;
}

const App = () => {
  const { data: overview, error, reload } = useResolver<Overview>('getOverview');

  if (!overview) {
    return error ? <ErrorBanner message={error} title="Tracebind could not load" /> : <Spinner label="Loading" />;
  }

  return (
    <Stack space="space.200">
      <Text>{summaryLine(overview)}</Text>
      <Tabs id="tracebind-tabs" shouldUnmountTabPanelOnChange>
        <TabList>
          <Tab>Untracked</Tab>
          <Tab>Ignored</Tab>
          <Tab>Resolved</Tab>
          <Tab>Settings</Tab>
        </TabList>
        <TabPanel><CommitTab tab="untracked" onChanged={reload} /></TabPanel>
        <TabPanel><CommitTab tab="ignored" onChanged={reload} /></TabPanel>
        <TabPanel><CommitTab tab="resolved" onChanged={reload} /></TabPanel>
        <TabPanel><SettingsTab overview={overview} onChanged={reload} /></TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
