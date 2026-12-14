# Next steps

Status on Dec 15, 2026. Deadline: Dec 22, 12:00 PT. Submit by Dec 22, 09:00 PT.

## Where things stand

- Development version 2.7.0 is deployed with the `rovo:mcp` module, the four-action Rovo agent, agent-authored detection, auto-suggest, bulk link, waive with a reason, the sibling signal and the updated overview.
- The blank page after linking a ticket is fixed and deployed (2.5.0 and later, commit `6424a97`). The docs are rewritten for the new pitch.
- Teamwork Graph was evaluated and left out on purpose. See `docs/SUBMISSION.md`.
- The GitHub remote is `sidkhuntia/tracebind` (private).

## Standing rule for UI work

Never put a component that uses hooks inside a `DynamicTable` cell, head or row. UI Kit calls cell components as plain functions (`content.type(content.props)` in `@forge/react/out/components/dynamic-table.js`), so their hooks become hooks of the table, and a change in row count unmounts the whole app. Keep state in `CommitTable` (`useSuggestions`) and render cells with hook-free functions. `test/frontend/commit-table.test.ts` guards this.

## Remaining

1. Deploy the finished frontend (one-click Link to KEY, confidence lozenge, first-run steps, scan progress bar, filters, waive modal, bulk review modal) to development. Check at desktop width and 390x844 for overflow and clipped text.
2. Verify on the dev site:
   - Rovo asks for confirmation before `link_commit` runs, and the link is written as the invoking user.
   - The user context reaches `link_commit` from Rovo Chat and from an external MCP client. If neither location holds an account ID, the action refuses to link.
   - The four tools show up under Connected apps → Tracebind → Tools after admin enablement.
   - Claude Code connects with `claude mcp add`, signs in with `/mcp`, and calls `suggest_issue_for_change`.
   - Link, Create ticket, Waive, Restore, Review matches, Load more and Suggest keep the table visible without a refresh.
3. ~~Add agent commits and a dependency bump to the demo repository.~~ Done Dec 15 with `pnpm seed:agents`. Run **Scan now** on the dev site to pick them up.
4. Deploy to production, set the production variables, create the distribution link, and test it on a clean site with `docs/JUDGES.md`.
5. Record the video from `docs/DEMO.md`, 3:30 to 4:00, and upload it to YouTube.
6. Fill in the Devpost fields from `docs/SUBMISSION.md`: select Best Agents and Best app with Atlassian MCP, add the install link, the video and a repository link judges can open. A submission can win at most one bonus.
7. Submit by Dec 22, 09:00 PT.
