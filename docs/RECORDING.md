# Recording the demo video

Target length 3:50. Devpost needs a public YouTube video under five minutes. Record each scene as its own clip and join them afterwards. A retake then costs one scene, not the whole video.

The word-for-word narration is in [SCRIPT.md](SCRIPT.md). The full timing table lives in [DEMO.md](DEMO.md). This file is the runbook: what to prepare, what to click and what to say.

## 1. Set up once (about 20 minutes)

**Recording tool.** Use QuickTime (File → New Screen Recording), OBS or Screen Studio. Record at 1920x1080 with the microphone on. Record the voice in the same take as the screen, not afterwards.

**Screen.**
- Turn on Do Not Disturb. Close Slack, mail and anything with notifications.
- Use a clean browser window with no bookmarks bar. Set zoom to 110%.
- In Jira, click **Only necessary** on the cookie banner once, so it never appears in a clip.
- Terminal font size 18 or larger. Light or dark, but the same in every clip.

**Browser tabs, in this order** (all on `one-atlas-zlvu.atlassian.net`, signed in):
1. Tracebind: `https://one-atlas-zlvu.atlassian.net/jira/software/projects/SHOP/apps/80f410b1-6456-4687-bbc6-f8fcf097db47/5645c62e-bb02-4c1b-b64d-6c121aa6e679`
2. Rovo Chat: `https://home.atlassian.com/o/6d094506-6862-4aa9-8b24-c2d3b63c01d7/chat?cloudId=a47294bd-ff0e-4696-a6c0-a2689f040ed5`
3. Jira issue SHOP-12: `https://one-atlas-zlvu.atlassian.net/browse/SHOP-12`
4. Confluence space ENG: `https://one-atlas-zlvu.atlassian.net/wiki/spaces/ENG/overview`

**Terminal.** Open two terminal windows in `demo-repo/` (the clone of `tracebind-demo/shop-api`), both with `claude` not yet started.

**Check the data.** On the Tracebind tab you should see roughly 32 to review, about 20 ready to link, 9 mistyped and 5 written by AI agents. Numbers shift a little after each scan. If the page is empty, open **Settings → Scan now** and refresh after a minute.

**Rows used in the script** (hashes are from the seeded repository):

| Use | Commit | What it is | Expected match |
| --- | --- | --- | --- |
| One-click link | `c005d4e` | add timeout to health check endpoint | SHOP-15, 92% |
| Bulk review | any ready rows | | 85% or more |
| Mistyped key | `cde593a` | `HSOP-1 clear expired sessions` | Link to SHOP-1 |
| Waive | `7840dde` | Dependabot, bump stripe | |
| Rovo | `567c41e` | Claude Code, record price and refund changes in the admin audit log | SHOP-12, about 80% |

`567c41e` stays out of the bulk review on purpose: it sits under 85%, so the bulk step will not take it before the Rovo scene. Do not use it anywhere else.

Do not rehearse on those rows. A linked row cannot be reset, and the seed scripts refuse to run twice. Rehearse on other rows, for example `4854987`, `8675d3d` or `49d3132`.

**Agent scene setup, in this order.**
1. Clip A (opening) is recorded first, before the skill and the MCP server exist. Make sure `demo-repo/.claude/skills/` does not exist yet and `claude mcp list` does not show `tracebind`.
2. After clip A, install both for clip E:
   ```sh
   mkdir -p demo-repo/.claude/skills
   cp -R skills/tracebind demo-repo/.claude/skills/
   claude mcp add --transport http tracebind https://mcp.atlassian.com/forge/80f410b1-6456-4687-bbc6-f8fcf097db47
   ```
   Then start `claude` in `demo-repo/`, run `/mcp`, pick **tracebind**, and sign in with Atlassian in the browser. You should see four tools. If it says the app is not allowed to expose tools, disconnect Confluence on the app's Connections tab, turn tools off and on again on the Details tab, then reconnect Confluence.

## 2. Record the scenes

Each scene lists the clicks, then the words. The words are a guide. Say them in your own voice, a little slower than feels natural.

### Clip A, 0:00 to 0:20, the problem (terminal)

Do: in `demo-repo/` start `claude` and type:

> In src/inventory/lock.ts make the lock timeout configurable through an environment variable, then commit it.

Let it finish. Run `git log -1` and show the commit with no Jira key and the `Co-Authored-By: Claude` line. Then `git push`.

Say: "Auditors ask for the Jira ticket behind every change. Nobody remembers to add the key, and this one was written by an AI agent."

After the push, go to Tracebind → **Settings → Scan now**, wait a minute, refresh. The new commit appears at the top with a Claude Code label.

### Clip B, 0:20 to 1:10, the triage page (Tracebind tab)

Do:
1. Show the header: commits to review, ready to link, written by AI agents. Pause two seconds.
2. Point at the new Claude Code row. Read the suggested issue, the confidence lozenge and the reason text.
3. Go to `c005d4e` and click **Link to SHOP-15**. The row moves to **Resolved** without a refresh.
4. Open the **Resolved** tab, then click the issue key to open SHOP-15 in Jira and show the linked commit.
5. Back on **Untracked**, find `cde593a`, the mistyped one. Click **Link to SHOP-1**.

Say: "Tracebind reads the Bitbucket history and finds commits with no Jira issue. Rows arrive already matched, with a confidence and a reason. If the key is mistyped, one click fixes it. Here is the agent commit, matched to the right issue, and I link it in one click."

### Clip C, 1:10 to 2:00, bulk review and waive (Tracebind tab)

Do:
1. Click **Review N ready matches**. Scroll the list so each issue and reason is visible.
2. Deselect two rows. Click the link button to link the rest.
3. Back on the table, find `7840dde` (Dependabot) and click **Waive**. Pick **Dependency update**, type "Automated bump, no ticket needed", confirm.
4. Open the **Waived** tab and show the row with its reason.

Say: "Anything at 85 percent or more goes into one review. I can still take a row out. A dependency bump does not need a ticket, so I waive it with a reason, and the reason is kept."

### Clip D, 2:00 to 2:30, Rovo (Rovo Chat tab)

Do:
1. In Rovo Chat open **Agents**, search "Tracebind", open the chat.
2. Type: `Suggest an issue for commit 567c41e in project SHOP.` Read one reason aloud.
3. Type: `Link it to SHOP-12.` Rovo should ask you to confirm before it links. Approve.
4. Wait for the answer that says it was linked. Switch to the SHOP-12 tab, refresh, and show the commit link.

Say: "The same logic is a Rovo agent. I ask for a suggestion, then tell it which issue. Rovo asks before it writes, and the link is made as me."

If Rovo does not show a confirmation, say only what you see. Do not claim a confirmation that did not appear.

### Clip E, 2:30 to 3:10, an agent that asks before it commits (terminal)

Do: in the second terminal in `demo-repo/` (skill and MCP installed), start `claude` and type:

> Make the checkout rate limit window configurable in src/checkout/rate-limit.ts and commit it.

Show the `suggest_issue_for_change` tool call. Open `.claude/skills/tracebind/SKILL.md` for two seconds to show the file that told the agent to call it. Show the result: a suggested issue (SHOP-2) and a ready commit message. Let Claude Code commit with that message and run `git log -1`.

Say: "A skill file tells the agent to ask Tracebind first. It sends the planned message and the changed files over MCP, gets back an issue and a ready commit message, and commits with the key."

### Clip F, 3:10 to 3:55, the audit report and close (Tracebind, then Confluence)

Do:
1. Tracebind → **Settings**. Under **Weekly report**, click **Publish report now**, then **Open the published report**.
2. Point at the linked-this-week line, the remaining commits and the **Waived with a reason** table.
3. Return to the Tracebind page and hold on the header for two seconds.

Say: "This is the evidence for an audit. Every commit traces back to why it exists, whether a person or an AI coding agent wrote it. Tracebind finds the ones that slipped through and helps agents ask before they commit."

## 3. Finish

1. Join clips A to F in order. Trim dead air. Keep it under 4:30.
2. Check the sound. Re-record only the scene that has a problem.
3. Upload to YouTube as **Public**. Title: "Tracebind: trace every commit, human or AI agent, to a Jira issue". Paste the Devpost description.
4. Open the YouTube link in a private window to confirm it plays without signing in.
5. Do not show tokens, `.env.seed`, the developer console secrets or the install link signature on screen.

## If something goes wrong

| Problem | What to do |
| --- | --- |
| Page shows no rows | Settings → Scan now, wait one minute, refresh. |
| Rows show a **Keyword match** label | The model was unavailable. Say so and show how another key is entered. |
| MCP will not connect or is slow | Re-record clip E later. If it still fails, show a previously recorded clip and say so. |
| Publish is slow | Open the report published earlier in ENG and say it is an earlier snapshot. |
| A row you needed is gone | Pick another row with the same state from the table above. Do not re-link. |
