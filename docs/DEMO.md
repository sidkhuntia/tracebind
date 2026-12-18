# Tracebind demo

For a shot-by-shot recording runbook with exact clicks and narration, see [RECORDING.md](RECORDING.md).

## Verify the production release

1. Create a Bitbucket repository access token with **Repository Read** on `tracebind-demo/shop-api`. From the app root, set it at the encrypted Forge prompt and deploy.

   ```sh
   forge variables set --encrypt -e production BITBUCKET_TOKEN
   forge deploy --non-interactive -e production
   ```

2. In the [Atlassian developer console](https://developer.atlassian.com/console/myapps), open **Tracebind → Distribution → Distribution controls → Edit**. Choose **Sharing**, fill in the app details, save, and copy the Jira installation link. Confluence reporting uses an optional connection on the same site. [Forge distribution instructions](https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app)
3. Test the link on a clean site using the [judge setup](JUDGES.md). Confirm the link row moves to **Resolved** without a page refresh. Exercise Link to KEY, Suggest, Create ticket, Waive and Restore. Open **Review matches** and link two rows. Check Load more if enough rows are available.
4. Check the agent surfaces on that site. In Rovo Chat, ask for a suggestion, then say "link it to KEY" and confirm that Rovo asks before it links. In admin.atlassian.com, enable the tools under **Connected apps → tracebind → Details → Tools**, add the server in Claude Code, and call `suggest_issue_for_change`. Check that `link_commit` writes as your own account.
5. Record the walkthrough below and add the public YouTube URL and verified installation link to Devpost. If showing live push ingestion, configure `BITBUCKET_WEBHOOK_SECRET` in production, redeploy, and create a webhook with that secret using the demo installation's URL. The judge walkthrough uses **Scan now**.

## Seeding

1. `cp .env.seed.example .env.seed` and fill in the six values (Jira token C, Bitbucket token B).
2. `pnpm seed:jira` creates the 15 SHOP issues (skips ones that exist) and writes `scripts/.seed-map.json`.
3. `pnpm seed:repo` clones `shop-api` into `demo-repo/`, adds 40 backdated commits plus a marker commit and three `--no-ff` merges, and pushes `main` and the branches. It refuses to run twice (marker commit `[tracebind-seed]`).
4. `pnpm seed:agents` adds five recent commits written by agents and a bot, and pushes `main`. It stops if they are already there.

Preview without touching anything: `pnpm seed:jira --dry-run`, `pnpm seed:repo --dry-run` and `pnpm seed:agents --dry-run`.

Commit mix (40): 16 linked, 4 lowercase key, 3 transposed prefix, 2 nonexistent issue, 1 key only in the branch name, 12 no key, 2 noise. The labels on each issue match the path words of its no-key commit, so suggestions have a clear right answer.

Agent and bot commits (5), all without a key: two Claude Code commits (audit log, health check), one Cursor commit (stock locking), one GitHub Copilot commit (international shipping) and one Dependabot bump of `stripe` to waive in the demo. `tracebind-demo/shop-api` already has them (pushed Dec 15).

For the opening shot, let Claude Code make one more real change in `demo-repo/` and commit it without a key, or record the Claude Code scene first and push its commit before the page scenes.

## Before recording

Use a dedicated demo site. Connect the seeded repository, run **Scan now** and refresh after it finishes. Wait for auto-suggest. Auto-suggest covers up to 50 open commits per scan, including older ones, so check that the rows you will use have a suggestion. At least three rows should be ready to link (confidence of 85 or more) for the bulk step. Save the report space and confirm Rovo is available. Enable the tools under **Connected apps → tracebind → Details → Tools**, add the server in Claude Code, and run `/mcp` once so you are signed in. Copy `skills/tracebind/` into the demo repository's `.claude/skills/`. Use the actual Jira keys from the seed map. Have Bitbucket, Jira, Confluence and a terminal open.

## Video script (3:30–4:00)

Devpost requires under five minutes. Aim for about 3:50.

| Time | Show and say |
| --- | --- |
| 0:00–0:20 | Terminal with Claude Code. It commits a change with a message that has no Jira key, and the trailer shows. "Auditors ask for the ticket behind every change. Nobody remembers, and an agent wrote this one." |
| 0:20–0:50 | Open **Tracebind** on the SHOP project page. Point to the counts for commits to review, ready to link and written by AI agents. Find a row with an agent label. Read the why-flagged text, the confidence lozenge and the reason. "These rows arrive already matched." |
| 0:50–1:10 | On a confident row, choose **Link to KEY**. The row moves to **Resolved**. Open the Jira issue and show the commit link. |
| 1:10–1:40 | Choose **Review matches**. Show the ready matches, each with its issue and reason. Deselect one, then link the rest in one step. "Anything at 85 or more is here. I can still take a row out." |
| 1:40–2:00 | On the dependency bump, choose **Waive**. Pick **Dependency update**, add a short note, and confirm. Show it under **Waived** with the reason. |
| 2:00–2:30 | In Rovo Chat, select Tracebind. Ask "Suggest an issue for commit HASH in SHOP." Read one reason. Then type "Link it to SHOP-x". Show the confirmation Rovo asks for, approve, and show the answer that says it was linked. |
| 2:30–3:10 | Back in Claude Code, make a second change with no key. Show the `suggest_issue_for_change` call from the Tracebind MCP server and the skill file that told the agent to call it. Show the result: a suggested issue and a ready commit message. Commit with that message. "The agent asks before it commits." |
| 3:10–3:35 | In **Settings**, choose **Publish report now**. Open the Confluence page. Point to the linked-this-week line, one remaining commit and the **Waived with a reason** table. "This is the evidence for an audit." |
| 3:35–3:55 | Return to the project page. "Every commit traces back to why it exists, whether a person or an AI coding agent wrote it. Tracebind finds the ones that slipped through, and helps agents ask before they commit." |

If the model is unavailable, show the **Keyword match** label and explain how a reviewer can enter another key. If MCP is slow or the connection fails, play a prepared clip of the Claude Code scene and say so. If publishing is slow, open a previously prepared report and identify it as an earlier snapshot. Do not record the diff of a file that holds secrets.
