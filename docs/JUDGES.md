# Test Tracebind on a Jira Cloud site

Use a Jira Cloud site where you are a site admin and can create or administer a test project. For the report walkthrough, use a site with Confluence and a space where you can add pages. For the agent walkthrough, use an account with access to Rovo Chat. The core steps take about 15 minutes. The MCP step is optional and adds about 10.

## Install and scan

1. Open the Forge installation link from Devpost, select your test site, and approve the Jira installation.
2. Create or open a Jira software project. Create two open tasks and keep their keys handy:
   - **Handle expired session redirects in auth middleware**, with the label `auth`.
   - **Add rate limiting to checkout**, with the label `checkout`.
3. Open **Tracebind** in the Jira project. The setup steps appear. Enter `tracebind-demo/shop-api` and select **Connect repo**. The first scan starts on its own, and a progress bar shows until it finishes. The submission uses a read-only connection to the sample repository. The manual scan requires only the Jira installation and project configuration.
4. Wait for the scan to finish and refresh the project page. After a scan, Tracebind matches up to 50 open commits, so rows arrive with a suggested issue. Find the commit **handle expired session in auth middleware redirect** (`297c31c`).

## Review a commit

1. Read the row. It shows why the commit was flagged, the suggested issue, a confidence lozenge, whether it is an **AI match** or a **Keyword match**, and a reason. A commit written by an AI agent or a bot carries a label.
2. Choose **Link to KEY** on a confident match, or choose **Suggest** and pick a key. You can enter the key yourself if the task is missing from the suggestions. Open **Resolved**, then open the Jira issue and check that its remote link points to the Bitbucket commit. Opening the target in Bitbucket requires an account with read access to the demo repository. You can verify the link target from Jira.
3. Open **Review matches**. The window lists every open commit whose top match has confidence of 85 or more. Clear any row you disagree with and link the rest in one step. A single request links at most 25.
4. Pick the Dependabot commit "Bump stripe from 15.0.0 to 15.2.1" and choose **Waive**. Select **Dependency update**, add a note, and confirm. Open **Waived** to see the reason, and choose **Restore** to undo it.
5. For another untracked commit, open **Create ticket** to review the populated fields.

## Try Rovo and Confluence

- In Rovo Chat, select the **Tracebind** agent. Ask "Which commits in PROJECT have no Jira issue?" and "Suggest an issue for commit HASH in PROJECT." Replace `PROJECT` with your Jira project key and `HASH` with a short hash from an untracked row. Then say "Link it to KEY" with an issue key of your own. Rovo asks you to confirm, and Tracebind writes the link as your account. Check the issue's links section.
- Connect Confluence on the same site through **Connected apps**. In **Tracebind → Settings**, save your Confluence space key and select **Publish report now**. Open the report and check the "Linked this week" line, that linked commits are absent from the remaining list, and the **Waived with a reason** table.

## Optional: use the MCP tools from Claude Code

This needs Claude Code, a Jira site admin account and about 10 minutes. `rovo:mcp` and external MCP clients are Preview features in Forge, so the steps can change.

1. In admin.atlassian.com, open **Apps → Sites →** your site **→ Connected apps →** the Tracebind app (listed as `tracebind`) **→ Details**. Under **Tools**, choose **Enable tools** and confirm. One switch exposes all four tools.
2. In a terminal, add the server, start Claude Code, run `/mcp`, and sign in with Atlassian.

   ```sh
   claude mcp add --transport http tracebind https://mcp.atlassian.com/forge/80f410b1-6456-4687-bbc6-f8fcf097db47
   ```

3. Ask Claude Code: "Use the Tracebind tool to find which issue in PROJECT a change that adds rate limiting to the checkout route belongs to. The planned commit message is 'add rate limiting to checkout'." It calls `suggest_issue_for_change` and returns suggested issues. If the top match has confidence of 70 or more, it also returns a commit message that starts with the key.
4. Optional: copy [skills/tracebind/SKILL.md](../skills/tracebind/SKILL.md) into `.claude/skills/tracebind/` in a repository you are testing. With the skill, Claude Code calls the tool on its own before it commits a change that has no key.
