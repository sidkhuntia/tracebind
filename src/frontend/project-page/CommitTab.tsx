import React, { useMemo, useState } from 'react';
import { Button, EmptyState, Inline, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import type { CommitTab as Tab } from '../../resolvers/types';
import type { CommitRow } from '../../shared/types';
import { BulkLinkModal } from './BulkLinkModal';
import { CommitTable } from './CommitTable';
import { CreateTicketModal } from './CreateTicketModal';
import { ErrorBanner } from './Feedback';
import { filterRows, type StatusFilter } from './filters';
import { call } from './hooks';
import { LinkModal } from './LinkModal';
import { UntrackedToolbar } from './UntrackedToolbar';
import { useCommitList } from './useCommitList';
import { WaiveModal } from './WaiveModal';

type Dialog = { kind: 'link' | 'create' | 'waive'; row: CommitRow } | { kind: 'bulk' };

const EMPTY: Record<Tab, { header: string; description: string }> = {
  untracked: {
    header: 'Nothing to review',
    description: 'Every scanned commit has a Jira issue, or the connected repositories have not been scanned yet. New commits appear here after each push.',
  },
  ignored: {
    header: 'No waived commits',
    description: 'Commits you waive appear here with the reason you gave. You can restore them at any time.',
  },
  resolved: {
    header: 'Nothing resolved yet',
    description: 'Commits you link to an issue, or turn into a ticket, appear here.',
  },
};

interface Props {
  tab: Tab;
  /** Open untracked commits with a strong cached suggestion; drives the "Review ready matches" button. */
  readyToLink?: number;
  /** Changes when a background scan finishes, to reload the first page. */
  refreshKey?: number;
  onChanged: () => void;
}

export const CommitTab = ({ tab, readyToLink = 0, refreshKey = 0, onChanged }: Props) => {
  const list = useCommitList(tab, refreshKey);
  const { rows, nextCursor, loading, loaded, error, setError, load } = list;
  const [busyId, setBusyId] = useState<string | undefined>();
  const [dialog, setDialog] = useState<Dialog | undefined>();
  const [waived, setWaived] = useState<CommitRow | undefined>();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');

  const visible = useMemo(() => (tab === 'untracked' ? filterRows(rows, status, query) : rows), [tab, rows, status, query]);

  const refresh = async () => {
    await load();
    onChanged();
  };

  // Runs one resolver call for one row, then refreshes the list and the page counts.
  const act = async (row: CommitRow, name: string, payload: Record<string, unknown>): Promise<boolean> => {
    setBusyId(row.id);
    const result = await call(name, payload);
    setBusyId(undefined);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    await refresh();
    return true;
  };

  const restore = async (row: CommitRow) => {
    setWaived(undefined);
    await act(row, 'restoreCommit', { id: row.id });
  };

  const linkTo = async (row: CommitRow, issueKey: string) => {
    setWaived(undefined);
    await act(row, 'linkCommit', { id: row.id, issueKey });
  };

  const closeDialog = () => setDialog(undefined);
  const finishDialog = async () => {
    closeDialog();
    await refresh();
  };
  const finishWaive = async (row: CommitRow) => {
    closeDialog();
    setWaived(row);
    await refresh();
  };

  if (!loaded && loading) return <Spinner label="Loading commits" />;

  const filtering = tab === 'untracked' && (status !== 'all' || query.trim() !== '');
  const showEmpty = loaded && !loading && !error && visible.length === 0;

  return (
    <Stack space="space.150">
      {waived ? (
        <SectionMessage appearance="success" title={`Waived ${waived.shortHash}`}>
          <Stack space="space.100">
            <Text>It moved to the Waived tab.</Text>
            <Inline space="space.100">
              <Button spacing="compact" isDisabled={busyId === waived.id} onClick={() => void restore(waived)}>Undo</Button>
              <Button spacing="compact" appearance="subtle" onClick={() => setWaived(undefined)}>Dismiss</Button>
            </Inline>
          </Stack>
        </SectionMessage>
      ) : null}
      {error ? (
        <Stack space="space.100">
          <ErrorBanner message={error} title="Tracebind could not update this list" />
          <Inline><Button isDisabled={loading} onClick={() => void load()}>Retry</Button></Inline>
        </Stack>
      ) : null}
      {tab === 'untracked' ? (
        <UntrackedToolbar
          status={status}
          query={query}
          readyToLink={readyToLink}
          onStatus={setStatus}
          onQuery={setQuery}
          onReview={() => setDialog({ kind: 'bulk' })}
        />
      ) : null}
      {loading ? <Inline space="space.100"><Spinner label="Refreshing commits" size="small" /><Text>Refreshing commits…</Text></Inline> : null}
      {showEmpty ? (
        filtering ? (
          <EmptyState header="No matching commits" description="Try a different filter or search. Filters only cover the commits loaded so far." />
        ) : (
          <EmptyState header={EMPTY[tab].header} description={EMPTY[tab].description} />
        )
      ) : (
        <CommitTable
          tab={tab}
          rows={visible}
          busyId={busyId}
          onWaive={(row) => setDialog({ kind: 'waive', row })}
          onRestore={(row) => void restore(row)}
          onLink={(row) => setDialog({ kind: 'link', row })}
          onLinkTo={(row, key) => void linkTo(row, key)}
          onCreate={(row) => setDialog({ kind: 'create', row })}
        />
      )}
      {dialog?.kind === 'link' ? <LinkModal row={dialog.row} onClose={closeDialog} onDone={() => void finishDialog()} /> : null}
      {dialog?.kind === 'create' ? <CreateTicketModal row={dialog.row} onClose={closeDialog} onDone={() => void finishDialog()} /> : null}
      {dialog?.kind === 'waive' ? <WaiveModal row={dialog.row} onClose={closeDialog} onDone={(row) => void finishWaive(row)} /> : null}
      {dialog?.kind === 'bulk' ? <BulkLinkModal onClose={closeDialog} onDone={() => void finishDialog()} /> : null}
      {nextCursor ? (
        <Inline>
          <Button isDisabled={loading} onClick={() => void load(nextCursor)}>
            Load more
          </Button>
        </Inline>
      ) : null}
    </Stack>
  );
};
