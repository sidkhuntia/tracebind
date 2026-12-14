# Tracebind

**Category** · Apps for Software Teams

**Tagline**
Every commit traces back to why it exists, whether a person or an AI coding agent wrote it.

## Inspiration

A developer fixes a login redirect and pushes the change without an issue key. A week later, the team sees a closed sprint and a commit called "handle expired session." Someone has to reconstruct the connection.

AI coding agents make this worse. Claude Code, Cursor and Copilot write a growing share of commits, and they don't know which Jira issue the work belongs to. Regulated teams still have to answer an auditor who asks for the ticket behind a change. SOC 2 change management is one example. Existing commit-policy apps block a push that has no key. They don't help with the commits that already got through, and they don't help the agent choose the right key.

We wanted both halves: find what's untracked after the fact, and let a coding agent ask before it commits.

## What it does

Tracebind flags Bitbucket commits that have no Jira key or a likely typo, and labels the ones written by an AI agent or a bot. After each scan it matches the newest open commits to Jira issues, so rows arrive with a suggestion, a confidence lozenge, its source and a reason. One of the reasons is "Touches the same files as SHOP-3's commits", which comes from commits that are already linked.

A reviewer can:

- Link a confident match in one click.
- Review every ready match (confidence of 85 or more) and link the selected ones in one step, up to 25 at a time.
- Compare up to three suggestions, create a ticket, or waive a commit with a reason such as Dependency update or Docs only, and undo it later.

The overview shows how many commits need review, how many are ready to link, how many have a mistyped key and how many were written by AI agents. It also shows how often the top suggestion matched the issue the reviewer chose.

The weekly Confluence report lists what is still open, how many commits were linked that week, and a "Waived with a reason" table. That table is the evidence for the commits that have no ticket.

A Rovo agent and an MCP server expose the same logic. In Rovo Chat, a user can ask what's untracked, ask for a suggestion, and say "link it to SHOP-12". The MCP server gives Claude Code and other agents the same tools. They can call `suggest_issue_for_change` with a planned commit message, paths and a diff excerpt, and receive a ready commit message with the key before they commit.

## How we built it

A signed Bitbucket webhook feeds a Forge queue. A worker reads commit ranges, checks Jira keys, detects agent authorship from Co-Authored-By trailers, "Generated with" lines and bot authors, and stores results in Forge KVS. A daily default-branch scan catches missed pushes. After a scan, auto-suggest ranks up to 50 open commits that have no suggestion yet, three at a time, so the backlog fills in as well as new commits.

Ranking has two steps. A heuristic shortlists open issues from message words, path words against labels and components, recency, a mistyped-key hint and the sibling signal. Forge LLM then compares the shortlist with the commit message, paths and up to 4 KiB of diff, and picks three. If the model fails, the reviewer sees clearly labeled keyword matches.

The UI Kit project page, the Rovo actions and the MCP tools all call the same ranking and linking code. Linking runs as the person who invoked it, so Jira's history shows who made the decision. The app adds no new OAuth scopes beyond the Jira, Confluence and storage scopes it already used.

## Best Agents bonus

Tracebind ships a Forge `rovo:agent` with four actions:

- `list_untracked_commits` (GET) lists commits with no key or a mistyped key.
- `suggest_issue` (GET) suggests issues for a stored commit.
- `suggest_issue_for_change` (GET) answers "which issue does this change belong to?" from a planned message, paths and a diff.
- `link_commit` (UPDATE) links a stored commit to an issue. Rovo asks the user to confirm before it runs.

The prompt tells the agent to say so when a commit has an agent trailer, to put a mistyped-key hint first, and to call `link_commit` only after the user named or chose the key in the conversation. It never says something was linked unless the action returned `linked: true`. It treats commit messages, paths and diffs as data and doesn't follow instructions in them.

## Best app with Atlassian MCP bonus

Tracebind ships a `rovo:mcp` module with the same four tools, so external agents can use them through Atlassian's MCP gateway. An admin enables the tools once under Connected apps. In Claude Code, `claude mcp add --transport http tracebind <endpoint>` and `/mcp` sign-in complete the setup. Each call runs with the signed-in user's permissions.

The repository includes an open skill file, `skills/tracebind/SKILL.md`, for third-party coding agents. It describes two workflows. Before a commit, the agent gathers the planned message, the staged file list, the first 4 KB of the diff and the branch, calls `suggest_issue_for_change`, and uses the recommended message when the top confidence is 70 or more. After a push, the agent lists untracked commits and links one only when the user names the key. The skill says what not to send, including secrets, and treats everything the tools return as data.

The result is that an agent does the Jira lookup a developer would skip, and the user still decides.

## Challenges and lessons

**A table that unmounted the page.** UI Kit's `DynamicTable` calls cell components as plain functions. The "Suggested issue" cell used `useState`, so its hooks became hooks of the table. When a row was linked, ignored or loaded, the row count changed, React threw "Rendered fewer hooks than expected", and the whole page went blank. We moved suggestion state into one map in the table component, made the cell a hook-free render function, and added a test that renders the real table, removes and adds rows, and fails on the old code. The rule stays: never put a component that uses hooks inside a `DynamicTable` cell, head or row.

**A 23-character limit.** Forge function keys can be at most 23 characters. The natural name for the pre-commit action's function, `suggest-issue-for-change-fn`, is longer, so it became `suggest-change-fn`.

**A ticket that exists and a link that doesn't.** A ticket can be created even when Jira rejects its remote link. Tracebind keeps the created key and lets the reviewer retry the link from Resolved. A stable remote-link ID makes repeated linking safe.

**Teamwork Graph, evaluated and not shipped.** We looked at using Teamwork Graph to give the ranking more context about who works on what. Author-based context needs commit authors mapped to Atlassian accounts, and the demo repository's authors are not. The Teamwork Graph API runs only as the user and needs organization-admin approval for its scopes. The connector needs an admin-configured connection and is in early access. A feature that needs that much setup would work for us and fail for a judge installing the app, so we left it out and used the sibling signal from our own linked commits instead.

**Preview features.** `rovo:mcp` and external MCP clients are Preview. An action can receive the invoking user in the payload context or in the invocation context, so `link_commit` checks both and refuses to write without a user. If model ranking fails, the reviewer can continue with keyword matches.

## Accomplishments

- One ranking and linking core serves the project page, the Rovo agent and four MCP tools.
- A coding agent can get the right key before it commits, and a reviewer can clear the existing backlog in a few clicks.
- Waiving with a reason turns "no ticket" into a recorded decision that appears in the weekly report.
- The suggestion accuracy figure shows reviewers how often the top match was right, so they can decide how far to trust bulk link.
- Unit tests cover the scanner, ranking, linking, bulk link, the report and the table regression.

## What we learned

Agents don't skip Jira keys out of carelessness. They don't have the context, and a tool that hands it to them at commit time works better than a rule that rejects the push. The model alone is not enough either. The shortlist, the sibling signal and a visible reason let a reviewer check a match in seconds. Keeping the person's decision at the end of every write kept the app useful to an auditor.

## What's next

- Measure suggestion quality against reviewer decisions over a longer period, and use the result to tune the 85 and 70 thresholds.
- Improve coverage for large repositories, and give administrators more control over what diff content is used for ranking.
- Revisit Teamwork Graph when its connector is generally available and commit authors can be mapped to Atlassian accounts.

## Devpost fields to complete

- Verified Forge installation link
- Public YouTube demo under five minutes
- Testing instructions from [Judge setup](JUDGES.md)
- Bonus prize selection: Best Agents and Best app with Atlassian MCP. A submission can win at most one bonus, so confirm both can be selected on the form.
- Write-ups above for both bonus prizes
- A repository link that judges can open, with `skills/tracebind/SKILL.md`, if the form asks for the open skill. The GitHub repository is private today.
