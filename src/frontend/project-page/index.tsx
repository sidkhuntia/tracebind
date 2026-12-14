import React, { useState } from 'react';
import ForgeReconciler, { Inline, Spinner, Stack, Tab, TabList, TabPanel, Tabs } from '@forge/react';
import type { Overview } from '../../resolvers/types';
import { CommitTab } from './CommitTab';
import { ErrorBanner } from './Feedback';
import { useResolver } from './hooks';
import { ScanButton } from './RepoSection';
import { NotScannedNotice, ScanStatus } from './ScanStatus';
import { SettingsTab } from './SettingsTab';
import { SetupGuide } from './SetupGuide';
import { Summary } from './Summary';
import { useScanWatch } from './useScanWatch';

const App = () => {
  const { data: overview, error, reload } = useResolver<Overview>('getOverview');
  // Bumped when a scan finishes so every commit tab reloads its first page.
  const [refreshKey, setRefreshKey] = useState(0);
  const running = overview?.repos.some((repo) => repo.scan.running) ?? false;
  const scan = useScanWatch(running, reload, () => setRefreshKey((key) => key + 1));

  if (!overview) {
    return error ? <ErrorBanner message={error} title="Tracebind could not load" /> : <Spinner label="Loading" />;
  }

  if (overview.repos.length === 0) {
    return <SetupGuide projectKey={overview.projectKey} isAdmin={overview.isAdmin} onChanged={reload} onScanQueued={scan.watch} />;
  }

  const neverScanned = !running && overview.repos.every((repo) => !repo.lastScanAt);

  return (
    <Stack space="space.200">
      <Summary overview={overview} />
      <ScanStatus repos={overview.repos} />
      {neverScanned ? (
        <NotScannedNotice>
          {overview.isAdmin ? (
            <Inline>
              <ScanButton disabled={false} onChanged={reload} onQueued={scan.watch} />
            </Inline>
          ) : null}
        </NotScannedNotice>
      ) : null}
      <Tabs id="tracebind-tabs" shouldUnmountTabPanelOnChange>
        <TabList>
          <Tab>Untracked</Tab>
          <Tab>Waived</Tab>
          <Tab>Resolved</Tab>
          <Tab>Settings</Tab>
        </TabList>
        <TabPanel><CommitTab tab="untracked" readyToLink={overview.counts.readyToLink} refreshKey={refreshKey} onChanged={reload} /></TabPanel>
        <TabPanel><CommitTab tab="ignored" refreshKey={refreshKey} onChanged={reload} /></TabPanel>
        <TabPanel><CommitTab tab="resolved" refreshKey={refreshKey} onChanged={reload} /></TabPanel>
        <TabPanel><SettingsTab overview={overview} onChanged={reload} onScanQueued={scan.watch} /></TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
