// Adds commits written by AI coding agents and a dependency bot to the already seeded demo repo,
// so the agent labels, the waive flow and the "written by AI agents" count have real data.
// Run after pnpm seed:repo. Safe to run twice: it stops if the commits are already there.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { detectAgent } from '../src/scanner/detect-agent';
import { fail, loadSeedEnv, requireEnv } from './lib/env';
import { createAuth, git, type Auth } from './lib/git';
import { AUTHORS, fileContent, type SeedAuthor } from './seed-data';

const DIR = 'demo-repo';
const HOUR_MS = 3_600_000;
const [PRIYA, MARCUS, LENA] = AUTHORS as [SeedAuthor, SeedAuthor, SeedAuthor];

const CLAUDE_FOOTER = '🤖 Generated with [Claude Code](https://claude.com/claude-code)\n\nCo-Authored-By: Claude <noreply@anthropic.com>';

interface AgentCommit {
  hoursAgo: number;
  author: SeedAuthor;
  message: string;
  files: { path: string; append?: boolean }[];
  /** Index of the seed issue a reviewer should pick, for the dry-run table only. */
  expectedIssue?: number;
}

export const AGENT_COMMITS: AgentCommit[] = [
  {
    hoursAgo: 6,
    author: PRIYA,
    message: `record price and refund changes in the admin audit log\n\nWrite an audit entry whenever an admin changes a price or issues a refund,\nwith the admin's id and the old and new values.\n\n${CLAUDE_FOOTER}`,
    files: [{ path: 'src/admin/audit-log.ts' }, { path: 'src/admin/prices.ts' }],
    expectedIssue: 12,
  },
  {
    hoursAgo: 5,
    author: MARCUS,
    message: 'lock the stock row during checkout so two buyers cannot take the last item\n\nCo-authored-by: Cursor Agent <cursoragent@cursor.com>',
    files: [{ path: 'src/inventory/stock.ts' }, { path: 'src/inventory/lock.ts' }],
    expectedIssue: 8,
  },
  {
    hoursAgo: 4,
    author: { name: 'Copilot', email: '198982749+Copilot@users.noreply.github.com' },
    message: `Quote international shipping from the destination country\n\nUse the delivery address country when looking up shipping zones.\n\nCo-authored-by: ${LENA.name} <${LENA.email}>`,
    files: [{ path: 'src/checkout/shipping.ts' }, { path: 'src/checkout/zones.ts' }],
    expectedIssue: 9,
  },
  {
    hoursAgo: 3,
    author: { name: 'dependabot[bot]', email: '49699333+dependabot[bot]@users.noreply.github.com' },
    message: 'Bump stripe from 15.0.0 to 15.2.1\n\nBumps [stripe](https://github.com/stripe/stripe-node) from 15.0.0 to 15.2.1.',
    files: [{ path: 'docs/dependencies.md', append: true }],
  },
  {
    hoursAgo: 2,
    author: LENA,
    message: `retry the health check database ping once before failing\n\n${CLAUDE_FOOTER}`,
    files: [{ path: 'src/health/check.ts' }],
    expectedIssue: 15,
  },
];

const subject = (c: AgentCommit) => c.message.split('\n')[0]!;

function alreadySeeded(auth: Auth): boolean {
  const first = subject(AGENT_COMMITS[0]!);
  return git(['log', '--all', '--fixed-strings', `--grep=${first}`, '--format=%H'], auth.env, auth, DIR).trim() !== '';
}

function apply(c: AgentCommit, revision: number, now: Date, auth: Auth): void {
  for (const f of c.files) {
    const target = join(DIR, f.path);
    mkdirSync(dirname(target), { recursive: true });
    const content = fileContent(f.path, revision);
    if (f.append && existsSync(target)) appendFileSync(target, content);
    else writeFileSync(target, content);
  }
  const date = new Date(now.getTime() - c.hoursAgo * HOUR_MS).toISOString();
  const env = { ...auth.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_COMMITTER_NAME: c.author.name, GIT_COMMITTER_EMAIL: c.author.email };
  git(['add', '-A'], env, auth, DIR);
  git(['commit', '-m', c.message, '--author', `${c.author.name} <${c.author.email}>`], env, auth, DIR);
}

function seed(): void {
  loadSeedEnv();
  const workspace = requireEnv('BB_WORKSPACE', 'Set it to your Bitbucket workspace id, for example tracebind-demo.');
  const repo = requireEnv('BB_REPO', 'Set it to the repository slug, for example shop-api.');
  const token = requireEnv('BB_TOKEN', 'Create a scoped API token with read:repository:bitbucket and write:repository:bitbucket.');
  const auth = createAuth(token);
  try {
    if (existsSync(join(DIR, '.git'))) {
      git(['checkout', 'main'], auth.env, auth, DIR);
      git(['pull', '--ff-only', 'origin', 'main'], auth.env, auth, DIR);
    } else {
      git(['clone', `https://bitbucket.org/${workspace}/${repo}.git`, DIR], auth.env, auth);
    }
    if (alreadySeeded(auth)) throw new Error(`${workspace}/${repo} already has the agent commits. Nothing to do.`);
    const now = new Date();
    AGENT_COMMITS.forEach((c, i) => apply(c, 900 + i, now, auth));
    git(['push', 'origin', 'main'], auth.env, auth, DIR);
    console.log(`Pushed ${AGENT_COMMITS.length} agent and bot commits to ${workspace}/${repo}. Select Scan now in Tracebind to pick them up.`);
  } finally {
    auth.cleanup();
  }
}

function dryRun(): void {
  for (const c of AGENT_COMMITS) {
    const agent = detectAgent(c.message, c.author.name, c.author.email) ?? 'none';
    console.log(`-${c.hoursAgo}h  ${agent.padEnd(14)} issue ${String(c.expectedIssue ?? '-').padEnd(3)} ${subject(c)}`);
  }
  console.log(`${AGENT_COMMITS.length} commits. Nothing was written or pushed.`);
}

try {
  if (process.argv.includes('--dry-run')) dryRun();
  else seed();
} catch (error) {
  fail(error);
}
