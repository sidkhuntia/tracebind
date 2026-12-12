# Tracebind demo

## Seeding

1. `cp .env.seed.example .env.seed` and fill in the six values (Jira token C, Bitbucket token B).
2. `pnpm seed:jira` creates the 15 SHOP issues (skips ones that exist) and writes `scripts/.seed-map.json`.
3. `pnpm seed:repo` clones `shop-api` into `demo-repo/`, adds 40 backdated commits plus a marker commit and three `--no-ff` merges, and pushes `main` and the branches. It refuses to run twice (marker commit `[tracebind-seed]`).

Preview without touching anything: `pnpm seed:jira --dry-run` and `pnpm seed:repo --dry-run`.

Commit mix (40): 16 linked, 4 lowercase key, 3 transposed prefix, 2 nonexistent issue, 1 key only in the branch name, 12 no key, 2 noise. The labels on each issue match the path words of its no-key commit, so suggestions have a clear right answer.

## 3-minute script

1. 0:00 Open the repo page in Bitbucket. Say: 40 commits, only some mention an issue.
2. 0:20 Open Tracebind. Show the overview: linked, mistyped and unlinked counts after the first scan.
3. 0:50 Mistyped tab: `shop-3`, `SHPO-7`, `SHOP-999`. Show the hint for the ones with a likely fix, and that the nonexistent key is flagged, not guessed.
4. 1:20 Unlinked tab: open "handle expired session in auth middleware redirect". Show the suggested issue (login redirect loops) with its reason.
5. 1:50 Accept a suggestion and show the link appear on the commit and on the Jira issue.
6. 2:15 Push a new commit with a key to `main`. Show the webhook updating the list without a manual scan.
7. 2:40 Branch-only case: the audit log commit is linked through `feature/SHOP-12-audit-log`.
8. 2:55 Close on the noise commits ("bump deps") staying unlinked on purpose.
