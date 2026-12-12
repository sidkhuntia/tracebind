import { useState } from 'react';
import type { CommitRow, Suggestion, SuggestionSet } from '../../shared/types';
import { UNREACHABLE, call } from './hooks';

const NOT_AVAILABLE = 'Suggestions are not available yet.';

interface SuggestState {
  busy: boolean;
  suggestion?: Suggestion;
  source?: SuggestionSet['source'];
  empty?: boolean;
  error?: string;
}

// Starts from the suggestion already cached on the row; the button asks the backend for one on demand.
export function useSuggestions(row: CommitRow) {
  const [state, setState] = useState<SuggestState>({ busy: false, suggestion: row.topSuggestion, source: row.suggestionSource });

  const suggest = async () => {
    setState({ busy: true });
    const result = await call<SuggestionSet>('getSuggestions', { id: row.id });
    if (!result.ok) {
      setState({ busy: false, error: result.error === UNREACHABLE ? NOT_AVAILABLE : result.error });
      return;
    }
    const [top] = result.data.items;
    setState(top ? { busy: false, suggestion: top, source: result.data.source } : { busy: false, empty: true });
  };

  return { state, suggest };
}
