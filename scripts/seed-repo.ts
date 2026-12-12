import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fail, loadSeedEnv, requireEnv } from './lib/env';
import { buildPlan, countByCategory, formatTable, type PlannedCommit } from './lib/plan';
import { placeholderKeyMap, type KeyMap } from './seed-data';

const DIR = 'demo-repo';
const MARKER = '[tracebind-seed]';
const MAP_FILE = 'scripts/.seed-map.json';

interface Auth {
  env: NodeJS.ProcessEnv;
  cleanup: () => void;
  scrub: (text: string) => string;
}

function createAuth(token: string): Auth {
  const dir = mkdtempSync(join(tmpdir(), 'tracebind-askpass-'));
  chmodSync(dir, 0o700);
  const script = join(dir, 'askpass.sh');
  writeFileSync(
    script,
    '#!/bin/sh\ncase "$1" in\n  Username*) echo x-bitbucket-api-token-auth ;;\n  *) printf "%s" "$TRACEBIND_BB_TOKEN" ;;\nesac\n',
  );
  chmodSync(script, 0o700);
  return {
    env: { ...process.env, GIT_ASKPASS: script, GIT_TERMINAL_PROMPT: '0', TRACEBIND_BB_TOKEN: token },
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
    scrub: (text) => text.split(token).join('***'),
  };
}

function git(args: string[], env: NodeJS.ProcessEnv, auth: Auth, cwd?: string): string {
  try {
    return execFileSync('git', ['-c', 'credential.helper=', ...args], {
      cwd,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? '';
    throw new Error(`git ${args[0]} failed: ${auth.scrub(stderr).trim()}`);
  }
}

function loadKeys(): KeyMap {
  if (!existsSync(MAP_FILE)) throw new Error(`${MAP_FILE} not found. Run pnpm seed:jira first.`);
  return JSON.parse(readFileSync(MAP_FILE, 'utf8')) as KeyMap;
}

function commitEnv(base: NodeJS.ProcessEnv, c: PlannedCommit): NodeJS.ProcessEnv {
  const date = c.date.toISOString();
  return {
    ...base,
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_DATE: date,
    GIT_COMMITTER_NAME: c.author.name,
    GIT_COMMITTER_EMAIL: c.author.email,
  };
}

function writeFiles(c: PlannedCommit): void {
  for (const f of c.files) {
    const target = join(DIR, f.path);
    mkdirSync(dirname(target), { recursive: true });
    if (f.append && existsSync(target)) appendFileSync(target, f.content);
    else writeFileSync(target, f.content);
  }
}

function applyCommit(c: PlannedCommit, auth: Auth, current: { branch: string }): void {
  const env = commitEnv(auth.env, c);
  const target = c.branch ?? 'main';
  if (target !== current.branch) {
    const args = c.branch ? ['checkout', '-b', c.branch, 'main'] : ['checkout', 'main'];
    git(args, env, auth, DIR);
    current.branch = target;
  }
  writeFiles(c);
  git(['add', '-A'], env, auth, DIR);
  git(['commit', '-m', c.message, '--author', `${c.author.name} <${c.author.email}>`], env, auth, DIR);
  if (c.lastOnBranch && c.branch) mergeBranch(c, c.branch, env, auth, current);
}

function mergeBranch(c: PlannedCommit, branch: string, env: NodeJS.ProcessEnv, auth: Auth, current: { branch: string }): void {
  const mergeEnv = { ...env, GIT_AUTHOR_NAME: c.author.name, GIT_AUTHOR_EMAIL: c.author.email };
  git(['checkout', 'main'], mergeEnv, auth, DIR);
  git(['merge', '--no-ff', branch, '-m', `Merge branch '${branch}'`], mergeEnv, auth, DIR);
  current.branch = 'main';
}

function hasMarker(auth: Auth): boolean {
  return git(['log', '--all', '--fixed-strings', `--grep=${MARKER}`, '--format=%H'], auth.env, auth, DIR).trim() !== '';
}

function prepareClone(url: string, auth: Auth): void {
  if (existsSync(join(DIR, '.git'))) {
    git(['checkout', 'main'], auth.env, auth, DIR);
    git(['pull', '--ff-only', 'origin', 'main'], auth.env, auth, DIR);
  } else {
    git(['clone', url, DIR], auth.env, auth);
  }
  if (hasMarker(auth)) {
    throw new Error(`${DIR}/ already contains the seed marker commit ${MARKER}. Refusing to seed twice. Delete the demo data in Bitbucket and ${DIR}/ first if you really want to start over.`);
  }
}

function markerCommit(first: PlannedCommit, auth: Auth): void {
  const date = new Date(first.date.getTime() - 60_000).toISOString();
  const env = { ...auth.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_COMMITTER_NAME: first.author.name, GIT_COMMITTER_EMAIL: first.author.email };
  git(['commit', '--allow-empty', '-m', `chore: start tracebind demo seed ${MARKER}`, '--author', `${first.author.name} <${first.author.email}>`], env, auth, DIR);
}

function seed(): void {
  loadSeedEnv();
  const workspace = requireEnv('BB_WORKSPACE', 'Set it to your Bitbucket workspace id, for example tracebind-demo.');
  const repo = requireEnv('BB_REPO', 'Set it to the repository slug, for example shop-api.');
  const token = requireEnv('BB_TOKEN', 'Create a scoped API token with read:repository:bitbucket and write:repository:bitbucket.');
  const plan = buildPlan(loadKeys(), new Date());
  const auth = createAuth(token);
  try {
    prepareClone(`https://bitbucket.org/${workspace}/${repo}.git`, auth);
    markerCommit(plan[0]!, auth);
    const current = { branch: 'main' };
    for (const c of plan) applyCommit(c, auth, current);
    const branches = [...new Set(plan.flatMap((c) => (c.branch ? [c.branch] : [])))];
    git(['push', 'origin', 'main', ...branches], auth.env, auth, DIR);
    console.log(`Pushed ${plan.length} commits on main and ${branches.length} merged branches to ${workspace}/${repo}.`);
  } finally {
    auth.cleanup();
  }
}

function dryRun(): void {
  const plan = buildPlan(placeholderKeyMap(), new Date());
  console.log(formatTable(plan));
  const counts = Object.entries(countByCategory(plan)).map(([k, v]) => `${k}=${v}`).join(' ');
  const merges = new Set(plan.flatMap((c) => (c.branch ? [c.branch] : []))).size;
  console.log(`${plan.length} commits (${counts}), plus 1 marker commit and ${merges} --no-ff merges. Nothing was written or pushed.`);
}

try {
  if (process.argv.includes('--dry-run')) dryRun();
  else seed();
} catch (error) {
  fail(error);
}
