# Voiceover script (about 3:50)

Read this while recording. About 525 words at a calm pace, with short pauses while the screen changes. Say the numbers you see on screen, not the ones written here. The clicks for each clip are in [RECORDING.md](RECORDING.md).

## Clip A, 0:00 to 0:20, terminal

Every change in a serious codebase should trace back to a Jira ticket. But people forget the key, and now AI coding agents write commits too. Here, Claude Code just changed our inventory lock and committed it. No ticket key. And it is already pushed.

## Clip B, 0:20 to 1:10, Tracebind page

This is Tracebind, inside the Jira project. It reads our Bitbucket history and finds commits that never reached an issue.

At the top, you can see how many commits need review, how many are ready to link, and how many were written by AI agents.

Here is the Claude Code commit I just pushed. Tracebind matched it to an issue, shows a confidence score, and tells me why.

This health check commit is a ninety-two percent match to SHOP-15. I link it in one click. It moves to Resolved, and the commit is attached to the Jira issue.

This one has a typo in the key: H, S, O, P, dash one. Tracebind spots it and offers SHOP-1. One click.

## Clip C, 1:10 to 2:00, bulk review and waive

Most of the backlog is already matched. Anything at eighty-five percent or higher goes into a single review, each with its issue and its reason.

I will take two rows out, and link the rest in one step.

Not everything needs a ticket. This is a Dependabot bump. I waive it, choose Dependency update, add a short note, and it is kept under Waived, with the reason.

## Clip D, 2:00 to 2:30, Rovo

The same logic is also a Rovo agent. In Rovo Chat, I ask Tracebind to suggest an issue for this commit. It says SHOP-12, and tells me why.

Now I say: link it to SHOP-12. Rovo asks me to confirm before it writes. I approve, and the commit shows up on the issue, linked as me.

## Clip E, 2:30 to 3:10, terminal

Agents can use Tracebind too. It is also an MCP server, and this skill file tells Claude Code to ask before it commits.

I ask for a change to the checkout rate limit. Before it commits, it calls suggest issue for change, with the message and the changed files.

Tracebind answers: SHOP-2, and a ready commit message with the key. Claude commits with that message. The agent asked before it committed.

## Clip F, 3:10 to 3:55, Confluence report

For audits, Tracebind publishes a report to Confluence. It shows what was linked this week, what is still open, and every waived commit with its reason. That is the evidence an auditor asks for.

Every commit traces back to why it exists, whether a person or an AI coding agent wrote it. Tracebind finds the ones that slipped through, and helps agents ask before they commit.

## Notes

- If Rovo does not show a confirmation in clip D, cut the sentence "Rovo asks me to confirm before it writes" and say only what you see.
- If a row shows a **Keyword match** label instead of an AI match, say so. Do not call it an AI match.
- Speak a little slower than feels natural. Leave a beat after each click so the screen settles before you talk.
