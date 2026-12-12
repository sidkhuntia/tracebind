import type { CommitRecord } from '../shared/types';

const MAX_ROWS_PER_REPO = 100;
const EMPTY_STATE = 'No untracked commits this week.';

export interface ReportInput {
  projectKey: string;
  records: CommitRecord[];
  weekOf: string;
  siteUrl?: string;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

function safeHref(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

function link(url: string, label: string): string {
  const href = safeHref(url);
  return href ? `<a href="${escapeXml(href)}">${escapeXml(label)}</a>` : escapeXml(label);
}

function statusText(r: CommitRecord): string {
  if (r.status !== 'mistyped') return 'No key';
  const bad = r.badKeys.join(', ');
  const hint = r.keyHint ? ` (did you mean ${r.keyHint}?)` : '';
  return `Mistyped: ${bad}${hint}`;
}

function suggestionText(r: CommitRecord): string {
  const top = r.suggestions?.items[0];
  return top ? `${top.issueKey} (${Math.round(top.confidence)}%)` : '—';
}

function row(r: CommitRecord): string {
  const firstLine = r.message.split('\n')[0];
  const cells = [
    link(r.url, r.shortHash),
    escapeXml(firstLine),
    escapeXml(r.authorName),
    escapeXml(r.date.slice(0, 10)),
    escapeXml(statusText(r)),
    escapeXml(suggestionText(r)),
  ];
  return `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
}

const HEADERS = ['Commit', 'Message', 'Author', 'Date', 'Status', 'Suggested issue'];

function repoSection(name: string, records: CommitRecord[]): string {
  const shown = records.slice(0, MAX_ROWS_PER_REPO);
  const head = `<tr>${HEADERS.map((h) => `<th>${h}</th>`).join('')}</tr>`;
  const extra = records.length - shown.length;
  const more = extra > 0 ? `<p>and ${extra} more</p>` : '';
  return `<h2>${escapeXml(name)}</h2><table><tbody>${head}${shown.map(row).join('')}</tbody></table>${more}`;
}

function groupByRepo(records: CommitRecord[]): Map<string, CommitRecord[]> {
  const groups = new Map<string, CommitRecord[]>();
  const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));
  for (const r of sorted) {
    const name = `${r.repo.workspace}/${r.repo.slug}`;
    groups.set(name, [...(groups.get(name) ?? []), r]);
  }
  return groups;
}

function closingLine(projectKey: string, siteUrl?: string): string {
  const base = siteUrl ? safeHref(siteUrl) : undefined;
  const project = base ? link(`${base.replace(/\/$/, '')}/browse/${projectKey}`, projectKey) : escapeXml(projectKey);
  return `<p>Link or ticket these in Jira → ${project} → Apps → Tracebind.</p>`;
}

export function buildReport(input: ReportInput): { title: string; storageXhtml: string } {
  const { projectKey, records, weekOf, siteUrl } = input;
  const title = `Tracebind: untracked work in ${projectKey}, week of ${weekOf}`;
  const groups = groupByRepo(records);
  const noKey = records.filter((r) => r.status !== 'mistyped').length;
  const mistyped = records.length - noKey;
  const summary = `<p>Open untracked commits: ${records.length} (${noKey} no key, ${mistyped} mistyped) across ${groups.size} ${groups.size === 1 ? 'repo' : 'repos'}.</p>`;
  const sections = groups.size === 0 ? `<p>${EMPTY_STATE}</p>` : [...groups].map(([n, rs]) => repoSection(n, rs)).join('');
  return { title, storageXhtml: summary + sections + closingLine(projectKey, siteUrl) };
}
