# Test Tracebind on a Jira Cloud site

Use a Jira Cloud site where you are a site admin and can create or administer a test project. For the report walkthrough, use a site with Confluence and a space where you can add pages. For the agent walkthrough, use an account with access to Rovo Chat.

## Install and scan

1. Open the Forge installation link from Devpost, select your test site, and approve the Jira installation.
2. Create or open a Jira software project. Create an open task named **Handle expired session redirects in auth middleware** and give it the label `auth`. Keep the issue key handy.
3. Open **Tracebind → Settings** in the Jira project. Enter `tracebind-demo/shop-api`, select **Connect repo**, then select **Scan now**. The submission uses a read-only connection to the sample repository. The manual scan requires only the Jira installation and project configuration.
4. Wait for the scan to finish, refresh the project page, and open **Untracked**. Find the commit **handle expired session in auth middleware redirect** (`297c31c`).

## Review a commit

1. Choose **Suggest** on the commit row. Compare the candidate issues with the commit message. If you see **Keyword match**, Tracebind used its fallback ranking.
2. Choose **Link** and confirm the task key. You can enter the key yourself if the task is missing from the suggestions. Open **Resolved**, then open the Jira issue and check that its remote link points to the Bitbucket commit. Opening the target in Bitbucket requires an account with read access to the demo repository. You can verify the link target from Jira.
3. For another untracked commit, open **Create ticket** to review the populated fields. To try the ignore workflow, choose **Ignore** on a different row, then **Restore** from **Ignored**.

## Try Rovo and Confluence

- In Rovo Chat, select the **Tracebind** agent. Ask “Which commits in PROJECT have no Jira issue?” and “Suggest an issue for commit 297c31c in PROJECT.” Replace `PROJECT` with your Jira project key. Try the second question before linking the sample commit.
- Connect Confluence on the same site through **Connected apps**. In **Tracebind → Settings**, save your Confluence space key and select **Publish report now**. Open the report and check that the linked commit is absent from the remaining untracked list.
