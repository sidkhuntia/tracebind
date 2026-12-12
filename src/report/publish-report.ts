import { createPage, findSpaceId, getPageVersion, updatePage } from '../clients/confluence';
import { TracebindError } from '../shared/errors';
import { log } from '../shared/log';
import type { CommitRecord } from '../shared/types';
import { listByProject } from '../storage/commits';
import { getReportPageId, getReportSettings, listConnectedRepos, setReportPageId } from '../storage/settings';
import type { ReportSettings } from '../storage/settings';
import { buildReport } from './build-report';
import { isoWeekKey, weekStart } from './iso-week';

const PAGE_LIMIT = 100;
const MAX_PAGES = 50;

const isOpenUntracked = (r: CommitRecord): boolean => r.status !== 'linked' && r.resolution === 'open';

async function collectOpenUntracked(projectKey: string): Promise<CommitRecord[]> {
  const all: CommitRecord[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGES; i += 1) {
    const page = await listByProject(projectKey, isOpenUntracked, cursor, PAGE_LIMIT);
    all.push(...page.records);
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  return all;
}

const isHttp = (err: unknown, ...codes: number[]): boolean =>
  err instanceof TracebindError && codes.some((c) => err.code === `http_${c}`);

function spaceError(spaceKey: string): TracebindError {
  return new TracebindError(
    'confluence_space_unreachable',
    `Tracebind can't reach Confluence space ${spaceKey}. Check the key in settings, and that Tracebind is installed in Confluence (forge install --product confluence).`,
  );
}

async function createNew(settings: ReportSettings, page: { title: string; storage: string }): Promise<{ id: string; url: string }> {
  try {
    const spaceId = await findSpaceId(settings.spaceKey);
    return await createPage({ spaceId, title: page.title, parentId: settings.parentPageId, storage: page.storage });
  } catch (err) {
    if (isHttp(err, 403, 404) || (err instanceof TracebindError && err.code === 'space_not_found')) throw spaceError(settings.spaceKey);
    throw err;
  }
}

async function updateExisting(id: string, page: { title: string; storage: string }): Promise<{ id: string; url: string } | undefined> {
  try {
    const version = await getPageVersion(id);
    return await updatePage({ id, version: version + 1, title: page.title, storage: page.storage });
  } catch (err) {
    if (isHttp(err, 404)) return undefined;
    throw err;
  }
}

export async function publishReportForProject(projectKey: string, now: Date = new Date()): Promise<{ pageUrl: string }> {
  const settings = await getReportSettings(projectKey);
  if (!settings) throw new TracebindError('report_not_configured', 'Set a Confluence space in Tracebind settings first.');
  const records = await collectOpenUntracked(projectKey);
  const { title, storageXhtml } = buildReport({ projectKey, records, weekOf: weekStart(now) });
  const page = { title, storage: storageXhtml };
  const week = isoWeekKey(now);
  const existingId = await getReportPageId(projectKey, week);
  const updated = existingId ? await updateExisting(existingId, page) : undefined;
  if (updated) return { pageUrl: updated.url };
  const created = await createNew(settings, page);
  await setReportPageId(projectKey, week, created.id);
  return { pageUrl: created.url };
}

export async function publishWeeklyReport(): Promise<void> {
  const projects = new Set((await listConnectedRepos()).map((c) => c.projectKey));
  for (const projectKey of projects) {
    try {
      if (!(await getReportSettings(projectKey))) continue;
      await publishReportForProject(projectKey);
      log('report_published', { projectKey });
    } catch (err) {
      log('report_failed', { projectKey, error: err instanceof TracebindError ? err.userMessage : 'unexpected error' });
    }
  }
}
