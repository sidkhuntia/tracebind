import { useState } from 'react';
import type { CommitRow, Suggestion, SuggestionSet } from '../../shared/types';
import { UNREACHABLE, call } from './hooks';

const NOT_AVAILABLE = 'Suggestions are not available yet.';

export interface SuggestState {
  busy: boolean;
  suggestion?: Suggestion;
  source?: SuggestionSet['source'];
  empty?: boolean;
  error?: string;
}

// Tracks the "Suggest" button state for every row of one table, keyed by commit id.
//
// Why one map instead of a hook per row: UI Kit's DynamicTable calls cell components as plain
// functions (content.type(content.props)), so any hook inside a cell becomes a hook of the table
// itself. When a link, ignore or "Load more" changed the row count, React saw a different number of
// hooks and threw "Rendered fewer hooks than expected", which unmounted the whole app (blank page).
// Keeping the state here, in a real component, keeps the hook count fixed whatever the rows are.
export function useSuggestions() {
  const [overrides, setOverrides] = useState<Record<string, SuggestState>>({});

  // Rows start from the suggestion cached by the backend until the user asks for a fresh one.
  const stateFor = (row: CommitRow): SuggestState =>
    overrides[row.id] ?? { busy: false, suggestion: row.topSuggestion, source: row.suggestionSource };

  const update = (id: string, next: SuggestState) => setOverrides((previous) => ({ ...previous, [id]: next }));

  const suggest = async (row: CommitRow) => {
    update(row.id, { busy: true });
    const result = await call<SuggestionSet>('getSuggestions', { id: row.id });
    if (!result.ok) {
      update(row.id, { busy: false, error: result.error === UNREACHABLE ? NOT_AVAILABLE : result.error });
      return;
    }
    const [top] = result.data.items;
    update(row.id, top ? { busy: false, suggestion: top, source: result.data.source } : { busy: false, empty: true });
  };

  return { stateFor, suggest };
}
