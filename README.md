# Tracebind

Every commit traces back to why it exists, whether a person or an AI coding agent wrote it. Agents such as Claude Code, Cursor and Copilot now write a growing share of commits and don't know the Jira context. Regulated teams still need a ticket behind each change as audit evidence, for example for SOC 2 change management.

Tracebind finds Bitbucket commits that have no Jira key or a likely typo, matches each one to a likely issue, and lets a reviewer link it in one click. It also lets coding agents ask before they commit, through a Rovo agent and a `rovo:mcp` server. Commit-policy apps block pushes. Tracebind reconciles the commits that got through and helps new ones start with a key.

## How it works

```text
Bitbucket push → signed Forge web trigger ─┐
Daily backfill or Scan now ────────────────┴→ scan queue → worker
                                                          ↓
                               Bitbucket changes + Jira key checks + agent detection
                                                          ↓
                                       auto-suggest for up to 50 open commits
                                                          ↓
                                                     Forge KVS
                              ┌───────────────────────────┼─────────────────────────┐
                       Jira project page       Rovo agent and rovo:mcp tools    Confluence report
                              ↓                            ↓
                    shared issue ranking ←── Claude Code, Cursor, other MCP clients
```

For a push, the worker fetches the commit range from Bitbucket. A backfill follows the default branch, starting with the last 90 days and then scanning beyond the saved cursor. Each commit is checked for Jira keys, and for a Co-Authored-By trailer or "Generated with" line from an AI coding agent or for a bot author. The page shows an agent label when it finds one.

After each scan, Tracebind ranks issues for up to 50 open commits that have no suggestion yet, newest first and three at a time, so rows arrive pre-matched. Older commits are included, so repeated scans fill the whole backlog. Ranking has two steps:

1. A heuristic shortlist scores open issues on message words, path words against labels and components, recency and a mistyped-key hint. It also uses a sibling signal. Issues whose already-linked commits touched the same files, or the same directories, rank higher, and the reason says so.
2. Forge LLM sees the commit text, paths, a diff excerpt of up to 4 KiB and the shortlist, and picks the top three. If it fails, **Keyword match** identifies the fallback.

Scores help reviewers compare candidates and are not calibrated probabilities. The project page, Rovo and the MCP tools share this ranking.

## Review on the project page

The Jira project page, **Tracebind**, shows what needs review:

- Counts for commits to review, ready to link, mistyped and written by AI agents. A ready match has a top suggestion with confidence of 85 or more.
- Suggestion accuracy: in how many linked decisions the top suggestion was the issue the reviewer chose.
- Scan progress while a scan runs.
- For each row, why it was flagged, the suggested issue with a confidence lozenge, its source (**AI match** or **Keyword match**) and a reason.
- **Link to KEY** for confident matches, plus Suggest, Create ticket and Waive.
- **Review matches** opens every ready match so a reviewer can deselect some and link the rest in one step. One request links at most 25 commits.
- **Waive** records a reason (Dependency update, Docs only, Revert, Build or config, Tests only, Other) and an optional note of up to 200 characters. A waived commit can be restored.

The weekly Confluence report lists the commits still open, the number linked this week, and a **Waived with a reason** table.

## Use Tracebind from Claude Code or Cursor

Tracebind exposes four tools through a `rovo:mcp` module, so a coding agent can check Jira before it commits.

| Tool | Type | What it does |
| --- | --- | --- |
| `suggest_issue_for_change` | Read | Takes a planned commit message, changed paths, a diff excerpt and the branch. Returns up to three open issues with a reason, and a ready commit message when the top confidence is 70 or more. If the message or branch already holds a real key, it says so. |
| `list_untracked_commits` | Read | Lists stored commits with no key or a mistyped key. |
| `suggest_issue` | Read | Suggests issues for a stored commit hash. |
| `link_commit` | Update | Links a stored commit to an issue the user named. It writes as the invoking user and refuses a commit that is already resolved. |

Setup:

1. A Jira site admin enables the tools in admin.atlassian.com → **Apps → Sites →** (the site) **→ Connected apps →** the Tracebind app **→ Details → Tools → Enable tools**. One switch exposes all four tools. If the endpoint then refuses to list tools while Confluence is connected, disconnect Confluence, turn the tools off and on again, and reconnect it.
2. Add the server to Claude Code, then run `/mcp` and sign in with Atlassian. The tools run with your own permissions.

   ```sh
   claude mcp add --transport http tracebind https://mcp.atlassian.com/forge/80f410b1-6456-4687-bbc6-f8fcf097db47
   ```

3. Give the agent the workflow in [skills/tracebind/SKILL.md](skills/tracebind/SKILL.md). It tells the agent to call `suggest_issue_for_change` before `git commit` when the message has no key, to use the recommended message only when one comes back, and to call `link_commit` only after the user names the key. In Claude Code, copy the folder to `.claude/skills/`. For Cursor or another agent, paste its steps into the project's rules file.

The skill tells the agent not to send secrets. The endpoint is the one Atlassian assigns to this app's id. The steps above are written for Claude Code. Another client needs HTTP MCP support and Atlassian sign-in to use it.

The Rovo agent offers the same tools in Rovo Chat. It links a commit only after the user names or chooses the key, and Rovo asks the user to confirm.

## Development installation

Use Node.js 24, pnpm, and a logged-in Forge CLI with access to the app registered in [manifest.yml](manifest.yml). Run these commands from the app root. Replace the example site with your Jira Cloud site.

```sh
pwd
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
forge lint
```

Create a [Bitbucket API token](https://support.atlassian.com/bitbucket-cloud/docs/using-api-tokens/) with only `read:repository:bitbucket` for an account that can read the intended repositories. Generate a separate random webhook secret and keep it in a password manager. Enter each value at the encrypted variable prompt.

```sh
forge variables set --encrypt -e development BITBUCKET_TOKEN
forge variables set --encrypt -e development BITBUCKET_WEBHOOK_SECRET
forge deploy --non-interactive --environment development
forge install --non-interactive --site example.atlassian.net --product jira --environment development
```

For reports, also install on Confluence on the same site.

```sh
forge install --non-interactive --site example.atlassian.net --product confluence --environment development
```

For an existing installation that needs new permissions, add `--upgrade` to the relevant install command after deploying. Redeploy after changing Forge variables. Local seed credentials are separate from the deployed app.

## Connect a project

1. As a Jira project admin, open **Tracebind → Settings**. Enter `workspace/repo-slug` and choose **Connect repo**. The first scan starts on its own; **Scan now** runs it again. A repository can belong to one project at a time. For an empty repository, push the first commit and scan again.
2. Choose **Show webhook URL**. In Bitbucket, open **Repository settings → Webhooks → Add webhook**. Paste the URL, enter the same webhook secret, select **Repository push**, and save. Repeat for each connected repository. Disconnecting stops new scans and leaves historical records in storage.
3. Refresh the project page after the scan. Rows for the newest commits arrive with a suggestion. Choose **Link to KEY** on a confident match, or **Suggest**, **Create ticket** or **Waive** on any row. Check the issue's links section. If ticket creation succeeds but linking fails, use **Resolved → Link** to retry with the existing key.
4. For reports, save a Confluence space key such as `ENG` in Settings and choose **Publish report now**. Repeating this in the same ISO week updates the project's existing page. Choose a space whose readers may see commit details.
5. In Rovo, ask Tracebind "Which commits in SHOP have no Jira issue?" Then ask for a suggestion using at least seven characters of a commit hash, and say "Link it to SHOP-12" to link it.

If Settings shows a Bitbucket 401, check token expiry and repository read access, replace the encrypted token, redeploy, and scan again. A disconnected repository's webhook is acknowledged without queuing a scan.

## Permissions and data

No new scopes were needed for the Rovo and MCP features.

| Manifest scope | Purpose |
| --- | --- |
| `storage:app` | Store repository connections, scan state, commit records, decisions, cached suggestions and report page IDs |
| `read:jira-work` | Check project permissions, validate issue keys, search candidates and load create fields |
| `write:jira-work` | Create tickets and remote links as the reviewer or the invoking user |
| `read:space:confluence` | Resolve a configured space key |
| `read:page:confluence` | Read the existing report version |
| `write:page:confluence` | Create and update weekly pages |

The backend calls `api.bitbucket.org`. Forge LLM receives commit text, changed paths, up to 4 KiB of diff when available, and candidate issue details. For `suggest_issue_for_change`, it receives the message, paths, diff excerpt and branch that the MCP client chooses to send. See the [privacy policy](docs/PRIVACY.md). Review the data policy for your repositories before connecting them. Background scans and candidate searches use app access. Suggestions are shared across the project. Use projects where viewers may see the connected repository metadata and candidate issues. Rovo and the MCP tools check Jira Browse Projects before reading stored commits.

## Limits

- Rovo `rovo:mcp` and external MCP clients are Preview features in Forge, and may change. A site admin must enable the tools before a client can call them.
- A scan fetches up to 500 commits by default. Large histories and bursts can leave gaps. Daily scans cover the default branch, so configure push events for feature branches.
- Auto-suggest covers up to 50 open commits per scan, to stay within the Forge LLM rate limit. Anything beyond that is picked up by the next scan, or right away when a reviewer chooses **Suggest**. A mistyped key with a verified hint (for example `shop-3`) gets a one-click **Link to SHOP-3** without the model.
- Bulk link handles at most 25 commits per request. **Review matches** lists up to 50 ready matches.
- Counts and accuracy on the overview read at most 500 relevant records, and show that they are lower bounds when they stop early.
- `suggest_issue_for_change` reads the first 4096 bytes of the diff and up to 50 paths. It uses the heuristic and the model, but not the sibling signal, because the change isn't committed yet. Nothing is stored.
- Agent detection reads trailers, footers and author names. It misses an agent commit that carries none of them, and a human can add a trailer to a commit. Treat the label as a hint.
- Jira remote links appear in the issue's links section. The app leaves Git history and the Development panel unchanged.
- When a required field is unsupported, use the Jira create screen and link the resulting issue. The app caches suggestions, so changes in Jira may take time to appear.
- Rovo lists up to 20 commits from at most 500 matching records. `link_commit` is the only Rovo action that writes to Jira. It links a stored commit to a key the user names. It can't create tickets.

See the [demo guide](docs/DEMO.md), [judge setup](docs/JUDGES.md), and [submission draft](docs/SUBMISSION.md).
