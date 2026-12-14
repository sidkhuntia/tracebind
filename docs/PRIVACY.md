# Tracebind Privacy Policy

Effective December 15, 2026

Tracebind is an independent Atlassian Forge app operated by Siddhartha Khuntia. It helps teams find Bitbucket Cloud commits without a matching Jira issue, review possible matches, let coding agents ask which issue a change belongs to, and publish optional reports to Confluence. This policy covers the app and this policy page.

## Data Tracebind processes

- **Bitbucket data.** When a project administrator connects a repository, Tracebind reads commit hashes, messages, author names, timestamps, branch information, changed file paths, and commit URLs. When available, Tracebind can fetch a short diff excerpt to help match a commit to a Jira issue. It processes push events when a Bitbucket webhook is configured. Tracebind checks each message for Co-Authored-By trailers, "Generated with" lines and bot author names, and stores the name of the AI coding agent or bot it finds as a label.
- **Jira data.** Tracebind reads project and issue information to check permissions, validate issue keys, and suggest matches. This can include issue keys, summaries, and labels. Tracebind stores Atlassian account IDs associated with repository connections and some review decisions, along with project settings, scan state, decisions, waive reasons and notes, and cached suggestions. A waive note is free text of up to 200 characters, written by a reviewer.
- **Optional outputs.** If a reviewer confirms a link or creates a ticket, Tracebind writes the corresponding issue or remote link to Jira. If a user links a commit through Rovo or an MCP client, Tracebind writes the remote link as that user. If a project administrator enables reporting, Tracebind writes summaries of remaining untracked commits, the number linked that week, and waived commits with their reasons and notes to the configured Confluence space. Access to those issues and pages follows the site's product permissions.

## Hosting, AI, and operations

Tracebind runs on Atlassian Forge and stores app records in Forge hosted storage. It uses Atlassian's Jira, Bitbucket Cloud, and optional Confluence and Rovo services to provide its features.

When model ranking is used for a stored commit, Tracebind sends the repository identifier, short commit hash, commit message, up to 50 changed file paths, up to 4 KiB of diff text when available, and candidate Jira issue keys, summaries, and labels to Atlassian Forge LLM. The ranking can also pass the keys of other issues whose linked commits touched the same files. Free-text fields and diffs may contain personal or confidential information. Rovo can display commit details and suggested issues in chat when users ask the Tracebind agent.

**Coding agents and the `suggest_issue_for_change` tool.** A Rovo user or an MCP client such as Claude Code can ask which issue a planned change belongs to. The client chooses what to send: a planned commit message or description, up to 50 changed file paths, a diff excerpt and a branch name. Tracebind reads only the first 4096 bytes of the diff. It sends these values, with candidate issue keys, summaries and labels, to Atlassian Forge LLM, and returns up to three suggestions. It doesn't store the message, paths, diff or branch, and it doesn't cache the result. If the model is unavailable, it ranks with keywords on the same data. The call runs with the signed-in user's Jira permissions, and Tracebind checks that the user can browse the project first. Do not send secrets, credentials or personal data in these fields. The Tracebind skill file tells agents to leave out `.env` files, keys and tokens, but Tracebind can't tell what a client sent. Calls from an external MCP client pass through Atlassian's Forge MCP service. Atlassian's own terms and policies cover that part of the path.

Forge logs record operational information such as scan counts, errors, project keys, and model token counts. They don't record commit messages or diffs. The developer can use these logs to troubleshoot the app, subject to the installation's log-sharing settings.

Cloudflare Pages hosts this policy. Tracebind adds no analytics to this page. Cloudflare may process IP addresses and request information to deliver and protect the site. GitHub handles visits to the support tracker and information users submit there. See the [Cloudflare privacy policy](https://www.cloudflare.com/privacypolicy/) and [GitHub privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Retention and your choices

Tracebind keeps commit history and review decisions in the installation's Forge storage without an automatic expiry. Disconnecting a repository stops future scans but leaves those records in place. Atlassian's [Forge storage lifecycle](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/) governs app storage after uninstall, including a 28-day recovery retention period. Issues, remote links, and Confluence pages created by the app can remain in those products after uninstall. Site administrators can manage them there. A site administrator can also turn off the MCP tools at any time under Connected apps.

To ask a privacy question or request access, correction, or deletion of data that Tracebind holds about you, contact Siddhartha Khuntia through the [Tracebind support tracker](https://github.com/sidkhuntia/tracebind-privacy/issues/new). Ask for a private follow-up and keep personal data and site details out of the public issue. You can also contact your Atlassian site administrator for data held in your organization's Jira or Confluence site.
