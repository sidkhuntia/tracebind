import Resolver from '@forge/resolver';
import { safe } from './context';
import { ignoreCommit, listCommits, restoreCommit } from './commits';
import { getOverview } from './overview';
import { connectRepo, disconnectRepo, getWebhookUrl, saveReportSettings, scanNow } from './settings';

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

export const handler = resolver.getDefinitions();
