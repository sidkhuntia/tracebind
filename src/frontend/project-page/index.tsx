import React, { useEffect, useState } from 'react';
import ForgeReconciler, { SectionMessage, Spinner, Tab, TabList, TabPanel, Tabs, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import type { Overview } from '../../resolvers';
import type { Result } from '../../shared/types';

const EMPTY_STATE = 'No commits yet. Connect a repo in Settings.';

function useOverview(): { overview?: Overview; error?: string } {
  const [state, setState] = useState<{ overview?: Overview; error?: string }>({});
  useEffect(() => {
    invoke<Result<Overview>>('getOverview')
      .then((response) => {
        const res = response as Result<Overview>;
        setState(res.ok ? { overview: res.data } : { error: res.error });
      })
      .catch(() => setState({ error: 'Tracebind could not load. Reload the page and try again.' }));
  }, []);
  return state;
}

const App = () => {
  const { overview, error } = useOverview();
  if (error) {
    return (
      <SectionMessage appearance="error" title="Tracebind could not load">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!overview) {
    return <Spinner label="Loading" />;
  }
  return (
    <Tabs id="tracebind-tabs">
      <TabList>
        <Tab>Untracked</Tab>
        <Tab>Ignored</Tab>
        <Tab>Resolved</Tab>
        <Tab>Settings</Tab>
      </TabList>
      <TabPanel><Text>{EMPTY_STATE}</Text></TabPanel>
      <TabPanel><Text>{EMPTY_STATE}</Text></TabPanel>
      <TabPanel><Text>{EMPTY_STATE}</Text></TabPanel>
      <TabPanel><Text>Project: {overview.projectKey}</Text></TabPanel>
    </Tabs>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
