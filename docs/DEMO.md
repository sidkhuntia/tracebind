# Tracebind demo

## Verify the production release

1. Create a Bitbucket repository access token with **Repository Read** on `tracebind-demo/shop-api`. From the app root, set it at the encrypted Forge prompt and deploy.

   ```sh
   forge variables set --encrypt -e production BITBUCKET_TOKEN
   forge deploy --non-interactive -e production
   ```

2. In the [Atlassian developer console](https://developer.atlassian.com/console/myapps), open **Tracebind → Distribution → Distribution controls → Edit**. Choose **Sharing**, fill in the app details, save, and copy the Jira installation link. Confluence reporting uses an optional connection on the same site. [Forge distribution instructions](https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app)
3. Test the link on a clean site using the [judge setup](JUDGES.md). Confirm the link row moves to **Resolved** without a page refresh. Exercise Suggest, Create ticket, Ignore and Restore. Check Load more if enough rows are available.
4. Record the walkthrough below and add the public YouTube URL and verified installation link to Devpost. If showing live push ingestion, configure `BITBUCKET_WEBHOOK_SECRET` in production, redeploy, and create a webhook with that secret using the demo installation's URL. The judge walkthrough uses **Scan now**.

## Seeding

1. `cp .env.seed.example .env.seed` and fill in the six values (Jira token C, Bitbucket token B).
2. `pnpm seed:jira` creates the 15 SHOP issues (skips ones that exist) and writes `scripts/.seed-map.json`.
3. `pnpm seed:repo` clones `shop-api` into `demo-repo/`, adds 40 backdated commits plus a marker commit and three `--no-ff` merges, and pushes `main` and the branches. It refuses to run twice (marker commit `[tracebind-seed]`).

Preview without touching anything: `pnpm seed:jira --dry-run` and `pnpm seed:repo --dry-run`.

Commit mix (40): 16 linked, 4 lowercase key, 3 transposed prefix, 2 nonexistent issue, 1 key only in the branch name, 12 no key, 2 noise. The labels on each issue match the path words of its no-key commit, so suggestions have a clear right answer.

## 3-minute script

Before recording, use a dedicated demo site. Connect the seeded repository, run **Scan now** and refresh after it finishes. Save the report space and confirm Rovo is available. Pick a real untracked hash, a typo, and a likely issue match. Use the actual Jira keys from the seed map. Have Bitbucket, Jira and Confluence open.

| Time | Show and say |
| --- | --- |
| 0:00–0:20 | Open a Bitbucket commit with no issue key. “Someone fixed a login redirect. How do we find the Jira ticket without asking the author?” |
| 0:20–0:45 | Open **Tracebind → Untracked**. Point to the missing-key and mistyped counts. Find a lowercase or transposed key and show the suggested correction if available. |
| 0:45–1:10 | Ask Tracebind in Rovo “Suggest an issue for commit HASH in SHOP.” Substitute the chosen hash. Read one reason and compare it with the commit message. |
| 1:10–1:40 | Choose **Link** on that row in Jira. Review the key and reason, confirm, then open the issue from **Resolved**. Follow its commit link back to Bitbucket. |
| 1:40–2:05 | On a different row, open **Create ticket**. Show the prefilled summary and description. Cancel if the change already has a ticket. Use **Ignore** on a noise commit and show **Ignored → Restore**. |
| 2:05–2:40 | In **Settings**, choose **Publish report now**. Open the Confluence page. Point out one remaining commit and show that the resolved commit is absent. |
| 2:40–3:00 | Return to **Untracked**. “A push adds work to this list. A reviewer decides what belongs in Jira. The weekly report shows what still needs attention.” |

If the model is unavailable, show the **Keyword match** label and explain how a reviewer can enter another key. If publishing is slow, open a previously prepared report and identify it as an earlier snapshot.
