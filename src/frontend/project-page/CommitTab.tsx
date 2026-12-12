import React, { useCallback, useEffect, useState } from 'react';
import { Button, Inline, Spinner, Stack, Text } from '@forge/react';
import type { CommitPage, CommitTab as Tab } from '../../resolvers/types';
import type { CommitRow } from '../../shared/types';
import { CommitTable } from './CommitTable';
import { ErrorBanner } from './Feedback';
import { CreateTicketModal } from './CreateTicketModal';
import { call } from './hooks';
import { LinkModal } from './LinkModal';

type Dialog = { kind: 'link' | 'create'; row: CommitRow };

interface Props {
  tab: Tab;
  onChanged: () => void;
}

export const CommitTab = ({ tab, onChanged }: Props) => {
  const [rows, setRows] = useState<CommitRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [busyId, setBusyId] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [dialog, setDialog] = useState<Dialog | undefined>();

  const load = useCallback(
    async (cursor?: string) => {
      setLoading(true);
      const result = await call<CommitPage>('listCommits', { tab, ...(cursor ? { cursor } : {}) });
      if (result.ok) {
        setRows((previous) => (cursor ? [...previous, ...result.data.rows] : result.data.rows));
        setNextCursor(result.data.nextCursor);
        setError(undefined);
      } else {
        setError(result.error);
      }
      setLoaded(true);
      setLoading(false);
    },
    [tab],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const mutate = async (name: 'ignoreCommit' | 'restoreCommit', row: CommitRow) => {
    setBusyId(row.id);
    const result = await call(name, { id: row.id });
    setBusyId(undefined);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    await load();
    onChanged();
  };

  const closeDialog = () => setDialog(undefined);
  const finishDialog = async () => {
    closeDialog();
    await load();
    onChanged();
  };

  if (!loaded && loading) return <Spinner label="Loading commits" />;

  return (
    <Stack space="space.150">
      {error ? (
        <Stack space="space.100">
          <ErrorBanner message={error} title="Tracebind could not update this list" />
          <Button isDisabled={loading} onClick={() => void load()}>Retry</Button>
        </Stack>
      ) : null}
      {loading ? <Inline space="space.100"><Spinner label="Refreshing commits" size="small" /><Text>Refreshing commits…</Text></Inline> : null}
      <CommitTable
        tab={tab}
        rows={rows}
        busyId={busyId}
        onIgnore={(row) => void mutate('ignoreCommit', row)}
        onRestore={(row) => void mutate('restoreCommit', row)}
        onLink={(row) => setDialog({ kind: 'link', row })}
        onCreate={(row) => setDialog({ kind: 'create', row })}
      />
      {dialog?.kind === 'link' ? <LinkModal row={dialog.row} onClose={closeDialog} onDone={() => void finishDialog()} /> : null}
      {dialog?.kind === 'create' ? <CreateTicketModal row={dialog.row} onClose={closeDialog} onDone={() => void finishDialog()} /> : null}
      {nextCursor ? (
        <Button isDisabled={loading} onClick={() => void load(nextCursor)}>
          Load more
        </Button>
      ) : null}
    </Stack>
  );
};
