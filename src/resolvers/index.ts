import Resolver from '@forge/resolver';
import { bulkLink, listMatchCandidates } from './bulk';
import { safe } from './context';
import { ignoreCommit, listCommits, restoreCommit } from './commits';
import { createTicket, getCreateForm, linkCommit } from './linking';
import { getOverview } from './overview';
import { publishReportNow } from './report';
import { connectRepo, disconnectRepo, getWebhookUrl, saveReportSettings, scanNow } from './settings';
import { getSuggestions } from './suggestions';

export type {
  BulkLinkInput, BulkLinkResponse, BulkLinkResult, CommitPage, CommitTab, IgnoreCommitInput, MatchCandidate,
  MatchCandidatesInput, Overview, OverviewCounts, RepoStatus, ScanProgress,
} from './types';

const resolver = new Resolver();
resolver.define('getOverview', safe(getOverview));
resolver.define('listCommits', safe(listCommits));
resolver.define('ignoreCommit', safe(ignoreCommit));
resolver.define('restoreCommit', safe(restoreCommit));
resolver.define('bulkLink', safe(bulkLink));
resolver.define('listMatchCandidates', safe(listMatchCandidates));
resolver.define('connectRepo', safe(connectRepo));
resolver.define('disconnectRepo', safe(disconnectRepo));
resolver.define('scanNow', safe(scanNow));
resolver.define('getWebhookUrl', safe(getWebhookUrl));
resolver.define('saveReportSettings', safe(saveReportSettings));
resolver.define('getSuggestions', safe(getSuggestions));
resolver.define('linkCommit', safe(linkCommit));
resolver.define('getCreateForm', safe(getCreateForm));
resolver.define('createTicket', safe(createTicket));
resolver.define('publishReportNow', safe(publishReportNow));

export const handler = resolver.getDefinitions();
