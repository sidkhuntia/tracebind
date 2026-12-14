import React from 'react';
import { ProgressBar, SectionMessage, Stack, Text } from '@forge/react';
import type { RepoStatus } from '../../resolvers/types';
import { plural } from './format';

// One indeterminate progress bar per repository that is scanning right now.
export const ScanStatus = ({ repos }: { repos: RepoStatus[] }) => {
  const running = repos.filter((repo) => repo.scan.running);
  if (running.length === 0) return null;
  return (
    <Stack space="space.100">
      {running.map((repo) => {
        const name = `${repo.workspace}/${repo.slug}`;
        return (
          <Stack key={name} space="space.050">
            <Text>{`Scanning ${name}… ${plural(repo.scan.processed, 'commit')} processed so far`}</Text>
            <ProgressBar isIndeterminate ariaLabel={`Scanning ${name}`} />
          </Stack>
        );
      })}
    </Stack>
  );
};

export const NotScannedNotice = ({ children }: { children?: React.ReactNode }) => (
  <SectionMessage appearance="information" title="Not scanned yet">
    <Stack space="space.100">
      <Text>Tracebind has not read this repository&apos;s history yet. Run a scan to see untracked commits.</Text>
      {children}
    </Stack>
  </SectionMessage>
);
