import Resolver from '@forge/resolver';
import { safe } from './context';
import { ignoreCommit, listCommits, restoreCommit } from './commits';
import { createTicket, getCreateForm, linkCommit } from './linking';
import { getOverview } from './overview';
import { publishReportNow } from './report';
import { connectRepo, disconnectRepo, getWebhookUrl, saveReportSettings, scanNow } from './settings';
import { getSuggestions } from './suggestions';

export type { CommitPage, CommitTab, Overview, RepoStatus } from './types';

const resolver = new Resolver();
resolver.define('getOverview', safe(getOverview));
resolver.define('listCommits', safe(listCommits));
resolver.define('ignoreCommit', safe(ignoreCommit));
resolver.define('restoreCommit', safe(restoreCommit));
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
