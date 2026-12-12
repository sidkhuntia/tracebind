import React from 'react';
import { Stack, Text } from '@forge/react';
import type { Overview } from '../../resolvers/types';
import { ReportSection } from './ReportSection';
import { RepoSection } from './RepoSection';
import { WebhookSection } from './WebhookSection';

interface Props {
  overview: Overview;
  onChanged: () => Promise<void> | void;
}

export const SettingsTab = ({ overview, onChanged }: Props) => (
  <Stack space="space.400">
    {overview.isAdmin ? null : <Text>Only project admins can change these settings.</Text>}
    <RepoSection repos={overview.repos} isAdmin={overview.isAdmin} onChanged={onChanged} />
    {overview.isAdmin ? <WebhookSection /> : null}
    <ReportSection spaceKey={overview.reportSpaceKey} isAdmin={overview.isAdmin} onChanged={onChanged} />
  </Stack>
);
