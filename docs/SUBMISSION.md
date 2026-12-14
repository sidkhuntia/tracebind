# Tracebind

**Category** · Apps for Software Teams

**Tagline**
Find Bitbucket commits missing from Jira and give reviewers a direct way to connect them.

## Inspiration

A developer fixes a login redirect and pushes the change without an issue key. A week later, the team sees a closed sprint and a commit called “handle expired session.” Someone has to reconstruct the connection. We wanted that investigation to start with the evidence in the commit.

## What it does

Tracebind flags missing or mistyped keys on a Jira project page. A reviewer can compare up to three suggested issues, inspect the reasons, and link the commit. If the work needs a ticket, Tracebind prepares a form using the project’s issue fields. Reviewers can also ignore routine changes and restore them later.

Rovo answers questions about untracked work and suggests issues for a given hash. The team can publish the remaining list to Confluence, where each project gets one report per week.

## How we built it

A signed Bitbucket webhook feeds a Forge queue. A worker reads commit ranges, checks Jira keys, and stores results in Forge KVS. A daily default-branch scan catches missed pushes. The UI Kit page and Rovo actions share a ranking function that shortlists open issues, then uses Forge LLM to compare them with the commit message, paths and a short diff excerpt.

## Best Agents bonus

Tracebind ships a Forge Rovo agent with two actions. Ask it which commits in a Jira project have no issue, then ask for an issue suggestion for one of those commits. The agent gives reviewers a way to investigate from Rovo Chat. Reviewers confirm links or create tickets on the Jira project page.

## Challenges and lessons

A ticket can be created even when Jira rejects its remote link. Tracebind keeps the created key and lets the reviewer retry the link from Resolved. A stable remote-link ID makes repeated linking safe. If model ranking fails, the reviewer can continue with clearly labeled keyword matches.

## What’s next

We want to measure suggestion quality against reviewer decisions, improve coverage for large repositories, and give administrators more control over what diff content is used for ranking.

## Devpost fields to complete

- Verified Forge installation link
- Public YouTube demo under five minutes
- Testing instructions from [Judge setup](JUDGES.md)
- Best Agents bonus selection and write-up above
