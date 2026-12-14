# Tracebind Privacy Policy

Effective December 14, 2026

Tracebind is an independent Atlassian Forge app operated by Siddhartha Khuntia. It helps teams find Bitbucket Cloud commits without a matching Jira issue, review possible matches, and publish optional reports to Confluence. This policy covers the app and this policy page.

## Data Tracebind processes

- **Bitbucket data.** When a project administrator connects a repository, Tracebind reads commit hashes, messages, author names, timestamps, branch information, changed file paths, and commit URLs. When available, Tracebind can fetch a short diff excerpt to help match a commit to a Jira issue. It processes push events when a Bitbucket webhook is configured.
- **Jira data.** Tracebind reads project and issue information to check permissions, validate issue keys, and suggest matches. This can include issue keys, summaries, and labels. Tracebind stores Atlassian account IDs associated with repository connections and some review decisions, along with project settings, scan state, decisions, and cached suggestions.
- **Optional outputs.** If a reviewer confirms a link or creates a ticket, Tracebind writes the corresponding issue or remote link to Jira. If a project administrator enables reporting, Tracebind writes summaries of remaining untracked commits to the configured Confluence space. Access to those issues and pages follows the site's product permissions.

## Hosting, AI, and operations

Tracebind runs on Atlassian Forge and stores app records in Forge hosted storage. It uses Atlassian's Jira, Bitbucket Cloud, and optional Confluence and Rovo services to provide its features.

When model ranking is used, Tracebind sends the repository identifier, short commit hash, commit message, up to 50 changed file paths, up to 4 KiB of diff text when available, and candidate Jira issue keys, summaries, and labels to Atlassian Forge LLM. Free-text fields and diffs may contain personal or confidential information. Rovo can display commit details and suggested issues in chat when users ask the Tracebind agent.

Forge logs record operational information such as scan counts, errors, project keys, and model token counts. The developer can use these logs to troubleshoot the app, subject to the installation's log-sharing settings.

Cloudflare Pages hosts this policy. Tracebind adds no analytics to this page. Cloudflare may process IP addresses and request information to deliver and protect the site. GitHub handles visits to the support tracker and information users submit there. See the [Cloudflare privacy policy](https://www.cloudflare.com/privacypolicy/) and [GitHub privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Retention and your choices

Tracebind keeps commit history and review decisions in the installation's Forge storage without an automatic expiry. Disconnecting a repository stops future scans but leaves those records in place. Atlassian's [Forge storage lifecycle](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/) governs app storage after uninstall, including a 28-day recovery retention period. Issues, remote links, and Confluence pages created by the app can remain in those products after uninstall. Site administrators can manage them there.

To ask a privacy question or request access, correction, or deletion of data that Tracebind holds about you, contact Siddhartha Khuntia through the [Tracebind support tracker](https://github.com/sidkhuntia/tracebind-privacy/issues/new). Ask for a private follow-up and keep personal data and site details out of the public issue. You can also contact your Atlassian site administrator for data held in your organization's Jira or Confluence site.
