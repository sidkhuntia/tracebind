# Next steps

## Blank page after linking a Jira ticket (fixed locally, not deployed)

- Cause: UI Kit's `DynamicTable` calls cell components as plain functions (`content.type(content.props)` in `@forge/react/out/components/dynamic-table.js`). The "Suggested issue" cell used `useState`, so its hooks became hooks of the table. Any change in row count (link, create ticket, ignore, Load more) made React throw "Rendered fewer hooks than expected" and unmount the whole app.
- Fix: suggestion state now lives in one map inside `CommitTable` (`useSuggestions`), and the cell is a hook-free render function. `test/frontend/commit-table.test.ts` renders the real table, removes and adds rows, and fails on the old code with the same error.
- Still to do: deploy to development, then in Jira link a ticket and check the table stays visible without a browser refresh. Also check ignore, restore, create ticket, Load more and Suggest.
- Rule for later UI work: never put a component that uses hooks inside a `DynamicTable` cell, head or row.

## GitHub

- The repository remote is `sidkhuntia/tracebind` on GitHub (private). Deployment 2.5.0's changes are pushed in `ac80863`.
