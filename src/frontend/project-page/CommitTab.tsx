import React, { useCallback, useEffect, useState } from 'react';
import { Button, Spinner } from '@forge/react';
import type { CommitPage, CommitTab as Tab } from '../../resolvers/types';
import type { CommitRow } from '../../shared/types';
import { CommitTable } from './CommitTable';
import { ErrorBanner } from './Feedback';
import { call } from './hooks';

interface Props {
  tab: Tab;
  onChanged: () => void;
}

export const CommitTab = ({ tab, onChanged }: Props) => {
  const [rows, setRows] = useState<CommitRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();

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

  if (loading && rows.length === 0 && !error) return <Spinner label="Loading commits" />;

  return (
    <>
      {error ? <ErrorBanner message={error} title="Tracebind could not update this list" /> : null}
      <CommitTable
        tab={tab}
        rows={rows}
        busyId={busyId}
        isLoading={loading}
        onIgnore={(row) => void mutate('ignoreCommit', row)}
        onRestore={(row) => void mutate('restoreCommit', row)}
      />
      {nextCursor ? (
        <Button isDisabled={loading} onClick={() => void load(nextCursor)}>
          Load more
        </Button>
      ) : null}
    </>
  );
};
