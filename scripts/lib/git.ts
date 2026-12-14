import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface Auth {
  env: NodeJS.ProcessEnv;
  cleanup: () => void;
  scrub: (text: string) => string;
}

// Hands the Bitbucket token to git through GIT_ASKPASS so it never lands in a URL, argv or .git/config.
export function createAuth(token: string): Auth {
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

export function git(args: string[], env: NodeJS.ProcessEnv, auth: Auth, cwd?: string): string {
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
