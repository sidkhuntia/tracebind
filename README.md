# Tracebind

Tracebind finds Bitbucket commits that have no Jira key or a likely typo. On the Jira project page, a reviewer can inspect a suggested issue, link the commit, create a ticket, or ignore it. Rovo can answer questions about the backlog. A weekly Confluence report gives the team a shared list of work still to review.

## How it works

```text
Bitbucket push → signed Forge web trigger ─┐
Daily backfill or Scan now ────────────────┴→ scan queue → worker
                                                          ↓
                                       Bitbucket changes + Jira key checks
                                                          ↓
                                                     Forge KVS
                                         ┌────────────────┼────────────────┐
                                  Jira project page   Rovo actions   Confluence report
                                         ↓                ↓
                                   shared issue ranking and suggestions
```

For a push, the worker fetches the commit range from Bitbucket. A backfill follows the default branch, starting with the last 90 days and then scanning beyond the saved cursor. The project page and Rovo share a shortlist of open issues. Forge LLM ranks candidates on demand. If ranking fails, **Keyword match** identifies the fallback. Scores help reviewers compare candidates and are not calibrated probabilities.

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

1. As a Jira project admin, open **Tracebind → Settings**. Enter `workspace/repo-slug`, choose **Connect repo**, then **Scan now**. A repository can belong to one project at a time. For an empty repository, push the first commit and scan again.
2. Choose **Show webhook URL**. In Bitbucket, open **Repository settings → Webhooks → Add webhook**. Paste the URL, enter the same webhook secret, select **Repository push**, and save. Repeat for each connected repository. Disconnecting stops new scans and leaves historical records in storage.
3. Refresh the project page after the scan. In **Untracked**, choose **Suggest** or **Link**. Confirm the key and check the issue’s links section. If ticket creation succeeds but linking fails, use **Resolved → Link** to retry with the existing key.
4. For reports, save a Confluence space key such as `ENG` in Settings and choose **Publish report now**. Repeating this in the same ISO week updates the project’s existing page. Choose a space whose readers may see commit details.
5. In Rovo, ask Tracebind “Which commits in SHOP have no Jira issue?” Then ask for a suggestion using at least seven characters of a commit hash.

If Settings shows a Bitbucket 401, check token expiry and repository read access, replace the encrypted token, redeploy, and scan again. A disconnected repository’s webhook is acknowledged without queuing a scan.

## Permissions and data

| Manifest scope | Purpose |
| --- | --- |
| `storage:app` | Store repository connections, scan state, commit records, decisions, cached suggestions and report page IDs |
| `read:jira-work` | Check project permissions, validate issue keys, search candidates and load create fields |
| `write:jira-work` | Create tickets and remote links as the reviewer |
| `read:space:confluence` | Resolve a configured space key |
| `read:page:confluence` | Read the existing report version |
| `write:page:confluence` | Create and update weekly pages |

The backend calls `api.bitbucket.org`. Forge LLM receives commit text, changed paths, up to 4 KiB of diff when available, and candidate issue details. Review the data policy for your repositories before connecting them. Background scans and candidate searches use app access. Suggestions are shared across the project. Use projects where viewers may see the connected repository metadata and candidate issues. Rovo checks Jira Browse Projects before reading stored commits.

## Limits

- A scan fetches up to 500 commits by default. Large histories and bursts can leave gaps. Daily scans cover the default branch, so configure push events for feature branches.
- Jira remote links appear in the issue’s links section. The app leaves Git history and the Development panel unchanged.
- When a required field is unsupported, use the Jira create screen and link the resulting issue. The app caches suggestions, so changes in Jira may take time to appear.
- Rovo lists up to 20 commits from at most 500 matching records. Rovo actions are read-only in Jira.

See the [demo guide](docs/DEMO.md), [judge setup](docs/JUDGES.md), and [submission draft](docs/SUBMISSION.md).
