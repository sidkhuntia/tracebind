import React, { useState } from 'react';
import { Button, DynamicTable, Form, FormFooter, Heading, Label, SectionMessage, Stack, Text, Textfield } from '@forge/react';
import type { RepoStatus } from '../../resolvers/types';
import { ErrorBanner } from './Feedback';
import { formatDate } from './format';
import { useAction } from './hooks';

const REPO_FORMAT = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;
const HEAD = (isAdmin: boolean) => ({
  cells: ['Repository', 'Last scan', ...(isAdmin ? ['Actions'] : [])].map((label) => ({ key: label, content: label })),
});

interface Props {
  repos: RepoStatus[];
  isAdmin: boolean;
  onChanged: () => Promise<void> | void;
}

const ConnectForm = ({ onChanged }: { onChanged: Props['onChanged'] }) => {
  const [value, setValue] = useState('');
  const [formError, setFormError] = useState<string | undefined>();
  const connect = useAction('connectRepo', async () => {
    setValue('');
    await onChanged();
  });

  const submit = async () => {
    const match = REPO_FORMAT.exec(value.trim());
    if (!match) {
      setFormError('Enter the repository as workspace/repo-slug, for example tracebind-demo/shop-api.');
      return;
    }
    setFormError(undefined);
    await connect.run({ workspace: match[1], slug: match[2] });
  };

  return (
    <Form onSubmit={submit}>
      <Label labelFor="repo-input">Repository (workspace/repo-slug)</Label>
      <Textfield id="repo-input" name="repo" value={value} placeholder="tracebind-demo/shop-api" onChange={(e) => setValue(String(e.target.value ?? ''))} />
      {formError ?? connect.error ? <ErrorBanner message={formError ?? connect.error ?? ''} title="Could not connect the repo" /> : null}
      <FormFooter align="start">
        <Button type="submit" appearance="primary" isDisabled={connect.busy}>
          {connect.busy ? 'Connecting…' : 'Connect repo'}
        </Button>
      </FormFooter>
    </Form>
  );
};

const ScanButton = ({ disabled, onChanged }: { disabled: boolean; onChanged: Props['onChanged'] }) => {
  const [result, setResult] = useState<string | undefined>();
  const scan = useAction<{ queued: number }>('scanNow', async ({ queued }) => {
    setResult(queued === 1 ? 'Queued 1 repository for scanning. Refresh in a minute.' : `Queued ${queued} repositories for scanning. Refresh in a minute.`);
    await onChanged();
  });
  return (
    <Stack space="space.100">
      <Button isDisabled={disabled || scan.busy} onClick={() => void scan.run()}>
        {scan.busy ? 'Queuing…' : 'Scan now'}
      </Button>
      {result ? <Text>{result}</Text> : null}
      {scan.error ? <ErrorBanner message={scan.error} title="Could not start the scan" /> : null}
    </Stack>
  );
};

export const RepoSection = ({ repos, isAdmin, onChanged }: Props) => {
  const disconnect = useAction('disconnectRepo', onChanged);
  const rows = repos.map((repo) => {
    const name = `${repo.workspace}/${repo.slug}`;
    const cells = [
      { key: 'repo', content: <Text>{name}</Text> },
      { key: 'scan', content: <Text>{repo.lastScanAt ? formatDate(repo.lastScanAt) : 'Not scanned yet'}</Text> },
    ];
    if (isAdmin) {
      const button = (
        <Button spacing="compact" isDisabled={disconnect.busy} onClick={() => void disconnect.run({ workspace: repo.workspace, slug: repo.slug })}>
          Disconnect
        </Button>
      );
      cells.push({ key: 'actions', content: button });
    }
    return { key: name, cells };
  });

  return (
    <Stack space="space.200">
      <Heading size="medium">Repositories</Heading>
      <DynamicTable head={HEAD(isAdmin)} rows={rows} emptyView={<Text>No repositories connected yet.</Text>} />
      {repos.filter((r) => r.lastError).map((r) => (
        <SectionMessage key={`${r.workspace}/${r.slug}`} appearance="warning" title={`Last scan of ${r.workspace}/${r.slug} failed`}>
          <Text>{r.lastError ?? ''}</Text>
        </SectionMessage>
      ))}
      {disconnect.error ? <ErrorBanner message={disconnect.error} title="Could not disconnect the repo" /> : null}
      {isAdmin ? (
        <>
          <ConnectForm onChanged={onChanged} />
          <ScanButton disabled={repos.length === 0} onChanged={onChanged} />
        </>
      ) : null}
    </Stack>
  );
};
