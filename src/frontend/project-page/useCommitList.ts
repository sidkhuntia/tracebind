import { useCallback, useEffect, useState } from 'react';
import type { CommitPage, CommitTab } from '../../resolvers/types';
import type { CommitRow } from '../../shared/types';
import { call } from './hooks';

// Loads one tab's commits page by page. `refreshKey` reloads the first page when it changes,
// which the page uses after a background scan finishes.
export function useCommitList(tab: CommitTab, refreshKey: number) {
  const [rows, setRows] = useState<CommitRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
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
      setLoaded(true);
      setLoading(false);
    },
    [tab],
  );

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  return { rows, nextCursor, loading, loaded, error, setError, load };
}
