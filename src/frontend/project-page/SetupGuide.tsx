import React from 'react';
import { Heading, Stack, Text } from '@forge/react';
import { ConnectForm } from './RepoSection';

interface Props {
  projectKey: string;
  isAdmin: boolean;
  onChanged: () => Promise<void> | void;
  onScanQueued?: () => void;
}

// Shown instead of the tabs until a repository is connected.
export const SetupGuide = ({ projectKey, isAdmin, onChanged, onScanQueued }: Props) => (
  <Stack space="space.300">
    <Stack space="space.050">
      <Heading size="large">Set up Tracebind</Heading>
      <Text>{`Find commits that never reached a ${projectKey} issue, then link or waive them.`}</Text>
    </Stack>
    <Stack space="space.100">
      <Heading size="small">Connect a Bitbucket repository</Heading>
      {isAdmin ? <ConnectForm onChanged={onChanged} onQueued={onScanQueued} /> : <Text>Ask a project admin to connect a repository.</Text>}
    </Stack>
    <Stack space="space.050">
      <Heading size="small">Scan its history</Heading>
      <Text>The first scan starts when you connect. Tracebind reads the commit history, checks each message for a valid issue key and suggests issues for the newest untracked commits.</Text>
    </Stack>
    <Stack space="space.050">
      <Heading size="small">Review untracked commits</Heading>
      <Text>Link each commit to an issue, create a ticket for it, or waive it with a reason.</Text>
    </Stack>
  </Stack>
);
