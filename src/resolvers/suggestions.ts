import { suggestForCommit } from '../ranking/suggest';
import type { SuggestionSet } from '../shared/types';
import type { ResolverRequest } from './context';
import { loadProjectCommit } from './own-commit';

interface SuggestionsInput { id?: unknown; refresh?: unknown }

export async function getSuggestions(req: ResolverRequest<SuggestionsInput>): Promise<SuggestionSet> {
  const record = await loadProjectCommit(req, req.payload?.id);
  return suggestForCommit(record, { refresh: req.payload?.refresh === true });
}
