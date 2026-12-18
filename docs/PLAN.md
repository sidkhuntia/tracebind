# Tracebind: build plan

## Status (Dec 15)

The plan below was written on Dec 12. Its core (webhook scan, ranking, project page, Rovo actions, linking, Confluence report) is built and deployed to the development site. The sections that follow are left as written, so some details (module list, resolver table, "Rovo actions are GET only") are out of date.

Shipped beyond the plan, in development version 2.7.0:

- A `rovo:mcp` module with four tools, and `skills/tracebind/SKILL.md` for third-party coding agents. The pitch is now "every commit traces back to why it exists, whether a person or an AI coding agent wrote it".
- Two more Rovo actions: `suggest_issue_for_change` (GET, takes a planned commit message, paths, a diff excerpt and a branch) and `link_commit` (UPDATE, written as the invoking user, with Rovo's confirmation). The "Rovo actions are GET only" rule no longer holds.
- Agent-authored detection from Co-Authored-By trailers, "Generated with" lines and bot authors, and a why-flagged text per commit.
- The sibling ranking signal, auto-suggest for up to 50 open commits after each scan (older ones included), and bulk link (confidence of 85 or more, at most 25 per request).
- Waive with a reason and an optional note, with undo, and a "Waived with a reason" table plus a "Linked this week" line in the Confluence report.
- An overview with counts, suggestion accuracy and scan progress.
- A project page UX pass (one-click Link to KEY, confidence lozenge, first-run steps, filters, waive and bulk review modals), being finished now.

Not done at the time of writing: production deploy, distribution link and the demo video. Later status lives in `docs/DEMO.md` and `docs/SUBMISSION.md`.

Teamwork Graph decision: evaluated and not shipped. Author-based context needs commit authors mapped to Atlassian accounts, and the demo repository's authors are not. The Teamwork Graph API runs only as the user and needs organization-admin approval for its scopes. The connector needs an admin-configured connection and is in early access. The submission enters Best Agents and Best app with Atlassian MCP instead.

Tracebind is a Forge app for Codegeist 2026. It finds Bitbucket commits that aren't linked to a Jira issue, suggests the right issue for each one, and lets a person link the commit, create a ticket, or ignore it. Nothing changes in Jira without a person clicking a button.

- Deadline: Dec 22, 2026, 12:00 PM PT. Today is Dec 12, so there are 10 days.
- Team: one person (Sid). An Opus coordinator runs Sonnet sub-agents (see part 4).
- Repo: `sidkhuntia/tracebind`, private on GitHub, created when execution starts.
- Environment (confirmed Dec 12): site `sidkhuntia.atlassian.net`, Jira space `SHOP` (board 2), Confluence space `ENG`, Rovo on. Bitbucket: workspace `tracebind-demo`, repo `shop-api`, branch `main`. Local: Node 24.24.0 (nvm default), Forge CLI 16.1.0. Agent shells must put `~/.nvm/versions/node/v24.24.0/bin` first on PATH, because they start on Node 22.
- Decisions already made (Dec 12):
  - One Jira app, with Confluence optional. It reads Bitbucket over REST using an API token.
  - A Bitbucket repo webhook calls a Forge web trigger on each push, and a daily backfill catches anything missed.
  - Ranking uses a heuristic shortlist, then `@forge/llm` (`claude-haiku-5-5`) picks the top 3. If the LLM fails, the heuristic result is used.
  - Nothing exists on the Atlassian side yet, so part 0 is a setup checklist.

---

## Part 0: Your setup checklist (Sid does this; about 45 minutes)

Do these in order. Agents can't do them because each needs your login.

| # | Task | Where | Done when |
|---|---|---|---|
| 0.1 | Create an Atlassian account | https://id.atlassian.com/signup | You can sign in |
| 0.2 | Create a free developer site with Jira and Confluence | https://go.atlassian.com/cloud-dev | `https://<site>.atlassian.net` opens Jira and Confluence |
| 0.3 | Turn on Rovo | Admin → Settings → Rovo (https://support.atlassian.com/organization-administration/docs/activate-or-deactivate-rovo-on-your-site/) | Rovo chat opens in Jira. If the free plan blocks it, start a free trial of Jira Standard on the site. |
| 0.4 | Create a Jira space (Jira renamed "projects" to "spaces"; the API and Forge still say "project"): Scrum, team-managed, key `SHOP`, name "Shop API" | Jira → sidebar **Spaces** → **+** | `SHOP` exists |
| 0.5 | Create a Confluence space: key `ENG`, name "Engineering" | Confluence → Spaces → Create | `ENG` exists |
| 0.6 | Sign in to Bitbucket with the same account and create a workspace (for example `tracebind-demo`) | https://bitbucket.org | Workspace exists |
| 0.7 | Create an empty repo `shop-api` (no README) | Bitbucket → Create repository | Repo is empty |
| 0.8 | Create API token A ("tracebind-app"), Bitbucket app, scope **`read:repository:bitbucket` only** | https://id.atlassian.com/manage-profile/security/api-tokens → "Create API token with scopes" | Token saved in your password manager |
| 0.9 | Create API token B ("tracebind-seed"), Bitbucket scopes `read:repository:bitbucket` and `write:repository:bitbucket`, for the seed script's `git push` | same page | Saved |
| 0.10 | Create API token C ("tracebind-jira-seed"), Jira scope `write:jira-work` and `read:jira-work`, for the issue seed script | same page | Saved |
| 0.11 | Install the Forge CLI on Node 24 (CLI 16 needs Node ^22.23.4 or ^24.22.1): `nvm install 24 && nvm alias default 24 && npm i -g @forge/cli pnpm` | terminal | `forge --version` prints 16.x (done Dec 12: Node 24.24.0, CLI 16.1.0) |
| 0.12 | `forge login` (email plus a classic API token from the same page) | terminal | `forge whoami` prints your account |
| 0.13 | Read the Codegeist 2026 rules on Devpost (agents got HTTP 403) and note video length, install-link rules, and whether judges need repo access | Devpost Codegeist page | Rules noted in `docs/SUBMISSION.md` |

Tokens go in your password manager and in `.env.seed` (gitignored, used only by seed scripts). They never go in code, the manifest, git, or chat.

---

## Part 1: What the Forge docs confirm (checked Dec 12, 2026)

Every module and scope below was checked against the live docs or the official OpenAPI specs (Jira v3, Confluence v2, Bitbucket 2.0).

### 1.1 Bitbucket

| Need | What exists | Source |
|---|---|---|
| Push events | `avi:bitbucket:push:repository` for the `trigger` module, scope `read:repository:bitbucket`. The payload has `push.commits[]` with `hash`, `message.value`, `message.truncated`, `date`, `author`, plus `push.truncated`. **It only works in an app installed on Bitbucket.** | https://developer.atlassian.com/platform/forge/events-reference/bitbucket/ |
| Bitbucket modules | `bitbucket:mergeCheck`, `repoCodeOverviewCard`, `repoPullRequestCard`, `repoMainMenuPage`, `workspaceGlobalPage`, and others. All are Bitbucket-only. | https://developer.atlassian.com/platform/forge/manifest-reference/modules/index-bitbucket/ |
| One app on Jira and Bitbucket | **No.** "Only Jira and Confluence are supported. One must be required; the other can be optional." Bitbucket is only in the Global Apps EAP, which has no documented Bitbucket syntax and requires `global:ui`. | https://developer.atlassian.com/platform/forge/app-compatibility/ |
| Read commits | `GET /2.0/repositories/{ws}/{repo}/commits?include=&exclude=` and `GET .../commit/{commit}`, scope `read:repository:bitbucket` | Bitbucket OpenAPI: https://dac-static.atlassian.com/cloud/bitbucket/swagger.v3.json |
| Changed files | `GET .../diffstat/{spec}`, scope `read:repository:bitbucket` | same |
| Diffs | `GET .../diff/{spec}`, scope `read:repository:bitbucket` | same |
| Auth from outside Bitbucket | An API token with scopes, sent as `Authorization: Bearer <token>` (Basic `email:token` also works) | https://support.atlassian.com/bitbucket-cloud/docs/using-api-tokens/ |
| Signed webhooks | `X-Hub-Signature: sha256=<hex HMAC of the raw body>` | https://support.atlassian.com/bitbucket-cloud/docs/manage-webhooks/ |

### 1.2 Rovo

| Need | What exists | Source |
|---|---|---|
| Agent | Module `rovo:agent` with `key`, `name` (30 characters max), `prompt` (inline or `resource:<key>;<path>`), `description`, `conversationStarters`, `actions` | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/ |
| Action | Top-level module `action` with `key`, `name`, `description`, `actionVerb` (GET, CREATE, UPDATE, DELETE, TRIGGER), `inputs` (string, integer, number, boolean), and `function` | https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/ |
| Action handler | `(payload, context)`. Inputs are top-level keys on `payload`, `payload.context.jira.projectKey` and `issueKey` are set when called from Jira, and `context.accountId` is the user. It returns a string or JSON, and the payload limit is 5 MB. | same |
| Hosts | Jira and Confluence only. No Bitbucket. | same |
| Calling an agent from code | **Not possible.** `rovo.open()` in `@forge/bridge` only opens the chat panel and returns `void`. | https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/ |
| LLM from code | `@forge/llm` `chat({ model, messages, max_completion_tokens })` plus the module `llm: [{ key, model: [claude] }]`. Adding it forces a **major version** upgrade. It allows 100 requests a minute, has no free allowance, and Haiku 5.5 costs $0.50 per 1M input tokens and $2.50 per 1M output tokens. Don't send `temperature` or `top_p` to 5.x models. | https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api/ , https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/ , https://developer.atlassian.com/platform/forge/limits-llm/ |
| Tutorial | `forge create --template rovo-agent-rovo` (CLI 10.8 or higher). Runtime is `nodejs24.x`. | https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-agent/ |

### 1.3 Jira, triggers, storage, Confluence

| Need | What exists | Source |
|---|---|---|
| Project page | `jira:projectPage` with `key`, `title`, `resource`, `resolver.function`, and `render: native` (UI Kit). Context gives `project.key`. Subpages need Custom UI, so Tracebind uses tabs instead. | https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/ |
| Scheduled triggers | `scheduledTrigger` with `interval` of `fiveMinute`, `hour`, `day`, or `week`. Up to 5 per app. The first run is about 5 minutes after deploy, with no user context and no retry. `timeoutSeconds` can go up to 900. | https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/ |
| Web trigger | `webtrigger` with `urlFormat: v2` and `response.type: dynamic`. The handler gets `{ body, headers, method }` and returns `{ statusCode, headers, body }`. The URL is public and unauthenticated, so the handler must verify the request. Get the URL with `forge webtrigger create` or `webTrigger.getUrl(key)`. | https://developer.atlassian.com/platform/forge/manifest-reference/modules/web-trigger/ , https://developer.atlassian.com/platform/forge/runtime-reference/web-trigger/ |
| Event triggers | The `trigger` module takes `events: [...]`. Not used here, because the Bitbucket events can't reach a Jira app. | https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/ |
| Storage | `@forge/kvs` with scope `storage:app`. Supports `kvs.get`, `set`, `delete`, and `query().where('key', WhereConditions.beginsWith(p)).limit().cursor().getMany()`. Values are 240 KiB at most. Keys are 500 characters at most and must match `[a-zA-Z0-9:._ -#]` (no `/` or `@`). | https://developer.atlassian.com/platform/forge/storage-reference/kvs/ , https://developer.atlassian.com/platform/forge/limits-kvs-ce/ |
| Outside egress | `permissions.external.fetch.backend: [api.bitbucket.org]` | https://developer.atlassian.com/platform/forge/manifest-reference/permissions/ |
| Secrets | `forge variables set --encrypt KEY` (prompts for the value), read with `process.env.KEY`, then redeploy. Under `forge tunnel`, use the `FORGE_USER_VAR_KEY` prefix. | https://developer.atlassian.com/platform/forge/cli-reference/variables-set/ |
| Jira and Confluence in one app | `app.compatibility: { jira: { required: true }, confluence: { required: false } }`. This **can't be changed after the first deploy**. | https://developer.atlassian.com/platform/forge/app-compatibility/ |

Jira and Confluence REST scopes, taken from the OpenAPI specs (https://developer.atlassian.com/cloud/jira/platform/swagger-v3.v3.json and https://dac-static.atlassian.com/cloud/confluence/openapi-v2.v3.json):

| Call | Endpoint | Scope used |
|---|---|---|
| Search open issues | `POST /rest/api/3/search/jql` | `read:jira-work` |
| Check keys exist | `POST /rest/api/3/issue/bulkfetch` | `read:jira-work` |
| List project keys | `GET /rest/api/3/project/search` | `read:jira-work` |
| Check the user is a project admin | `GET /rest/api/3/mypermissions` | `read:jira-work` |
| Create-meta | `GET /rest/api/3/issue/createmeta/{project}/issuetypes[/{id}]` | `read:jira-work` |
| Create an issue | `POST /rest/api/3/issue` | `write:jira-work` |
| Add a remote link | `POST /rest/api/3/issue/{key}/remotelink` | `write:jira-work` |
| Find a space | `GET /wiki/api/v2/spaces?keys=` | `read:space:confluence` |
| Read a page version | `GET /wiki/api/v2/pages/{id}` | `read:page:confluence` |
| Create or update a page | `POST /wiki/api/v2/pages`, `PUT /wiki/api/v2/pages/{id}` | `write:page:confluence` |

Jira uses the classic scopes (`read:jira-work` and `write:jira-work`) because each granular set for these endpoints is longer and broader, for example `search/jql` pulls in `read:audit-log:jira`. Confluence v2 only offers granular scopes, so it uses the three granular ones.

---

## Part 2: What isn't possible, and the fallback

| # | Limitation | Fallback in Tracebind |
|---|---|---|
| 1 | One Forge app can't span Jira and Bitbucket (only Global Apps EAP). | A single Jira app reads Bitbucket through `api.bitbucket.org` with a read-only API token stored as an encrypted Forge variable. |
| 2 | `avi:bitbucket:push:repository` doesn't reach a Jira app. | A Bitbucket **repo webhook** (`repo:push`) posts to a Forge **web trigger**. The handler checks the HMAC and puts the push on a queue. A **daily** backfill catches missed pushes. |
| 3 | The web trigger URL is public. | It rejects any request without a valid `X-Hub-Signature` (HMAC-SHA256 with `BITBUCKET_WEBHOOK_SECRET`, compared in constant time), returning 401. |
| 4 | The push payload's commit list can be truncated. | The handler ignores the commit list. It takes `old` and `new` hashes from each change and fetches the range with `commits?include=new&exclude=old`. |
| 5 | A Rovo agent can't be called from code. | The ranker is shared code (heuristic plus `@forge/llm`). The Rovo action `suggest_issue` and the project page both call it. |
| 6 | There's no free LLM allowance. | Haiku 5.5 with a short prompt, about 1.5K tokens per call. Results are cached on the commit record, so the demo costs cents. If the LLM fails or returns bad JSON, the heuristic result is shown with the label "Keyword match". |
| 7 | Diffs can be large. | Always use diffstat paths, capped at 50. Send the first 4 KB of the diff to the LLM only. If fetching the diff fails, rank on the message and paths (this is the fallback you asked about). |
| 8 | Not eligible for "Runs on Atlassian" (outside egress and a dynamic web trigger). | Accepted. The Codegeist 2026 forum post lists no Runs on Atlassian bonus. The bonuses are Best Rovo Agent, MCP App, Teamwork Graph, and Marketplace Published App. |
| 9 | A Jira-required app with optional Confluence can only be listed on Marketplace as a paid app. | Skip the Marketplace bonus. If it matters later, drop Confluence and write the report to a Jira issue. That has to be decided **before the first deploy**, because compatibility can't change afterwards. |
| 10 | You can't control when a `week` trigger fires (about 5 minutes after deploy, then weekly). | The Settings tab gets a "Publish report now" button. Reports are keyed by ISO week, so a re-run updates the same page. |
| 11 | KVS has no secondary indexes. | Keys are prefixed by project (`c:SHOP:...`), plus a hash pointer key (`h:<hash>`), so short-hash lookups use `beginsWith`. Fine for hundreds of commits. Custom entities can come after the hackathon. |
| 12 | A remote link shows under the issue's links, not in the Development panel (that needs the dev-info API, which Forge doesn't offer here). | Accepted. The link uses `relationship: "commit"` and a stable `globalId`, so it's idempotent. |
| 13 | Create-meta can return required fields that a simple form can't render (cascading select, user picker, custom types). | The form supports text, paragraph, number, select, multi-select, labels and date. For anything else it shows "This project needs <field>, which Tracebind can't fill in. Create the ticket in Jira instead." with a link. |
| 14 | Webhook field names in `repo:push` aren't fully confirmed (the event-payloads page failed to load). | Task 2B verifies them from Bitbucket's "View requests" log on a real delivery, then sets the parser's types. The parser treats every field as optional and validates them. |

---

## Part 3: Architecture

### 3.1 Data flow

```
git push ─► Bitbucket repo webhook (repo:push, signed)
              │
              ▼
   webtrigger "bitbucket-push"  ── verify HMAC ──► 401 if bad
              │ enqueue {repo, include, exclude}
              ▼
   queue "scan-queue" ─► consumer "scan-worker"   ◄── scheduledTrigger "daily-backfill" enqueues one job per connected repo
              │ Bitbucket REST: commits, diffstat
              │ Jira REST (asApp): project keys, bulkfetch
              ▼
   classify → linked | mistyped | nokey  ─► KVS  c:<PROJ>:<ws>:<repo>:<hash>
                                                    h:<hash> → pointer

   Jira project page (UI Kit) ─ resolvers ─► list, suggest, link, create, ignore   (writes run asUser)
   Rovo agent "Tracebind" ─ action suggest_issue (GET) ─► shared ranker
   scheduledTrigger "weekly-report" ─► Confluence v2 page per project per ISO week
```

Rules:
- Background work (scanner, backfill, report) uses `asApp` and **never writes to Jira**.
- Every Jira write (create issue, remote link) runs `asUser()` from a project-page resolver after a click, so Jira permissions and history show the real person.
- The Rovo actions are GET only.

### 3.2 manifest.yml (target for the end of step 6)

Steps add modules gradually (see each step). Only the coordinator edits this file.

```yaml
app:
  id: ari:cloud:ecosystem::app/<filled-by-forge-create>
  runtime:
    name: nodejs24.x
  compatibility:          # set in step 1, BEFORE the first deploy; it can't change afterwards
    jira:
      required: true
    confluence:
      required: false

modules:
  jira:projectPage:
    - key: tracebind-project-page
      title: Tracebind
      resource: project-page
      resolver:
        function: resolver
      render: native

  rovo:agent:
    - key: tracebind-agent
      name: Tracebind
      description: Finds Bitbucket commits with no Jira issue and suggests where each one belongs.
      prompt: resource:agent-prompt;agent.txt
      conversationStarters:
        - Which commits in this project have no Jira issue?
        - Suggest an issue for commit 3f2a9c1
      actions:
        - suggest-issue
        - list-untracked-commits

  action:
    - key: suggest-issue
      name: suggest_issue
      function: suggest-issue-fn
      actionVerb: GET
      description: Suggests the three open Jira issues that best match a Bitbucket commit, each with a confidence score and a one-line reason.
      inputs:
        commitHash:
          title: Commit hash
          type: string
          required: true
          description: Full or short (7+ characters) Bitbucket commit hash.
        projectKey:
          title: Jira project key
          type: string
          required: false
          description: Jira project to search. Defaults to the current project.
    - key: list-untracked-commits
      name: list_untracked_commits
      function: list-untracked-fn
      actionVerb: GET
      description: Lists commits in a Jira project's connected repos that have no Jira issue or a mistyped key.
      inputs:
        projectKey:
          title: Jira project key
          type: string
          required: false
          description: Jira project. Defaults to the current project.

  webtrigger:
    - key: bitbucket-push
      function: webhook-fn
      urlFormat: v2
      response:
        type: dynamic

  consumer:                 # VERIFY exact keys in task 2A (async events docs)
    - key: scan-consumer
      queue: scan-queue
      function: scan-worker-fn

  scheduledTrigger:
    - key: daily-backfill
      function: backfill-fn
      interval: day
    - key: weekly-report
      function: report-fn
      interval: week

  llm:                      # added in step 3; forces a major version upgrade
    - key: tracebind-llm
      model:
        - claude

  function:
    - key: resolver
      handler: index.resolver
    - key: suggest-issue-fn
      handler: index.suggestIssueAction
    - key: list-untracked-fn
      handler: index.listUntrackedAction
    - key: webhook-fn
      handler: index.handleBitbucketWebhook
    - key: scan-worker-fn
      handler: index.scanWorker
      timeoutSeconds: 900
    - key: backfill-fn
      handler: index.runBackfill
    - key: report-fn
      handler: index.publishWeeklyReport
      timeoutSeconds: 300

resources:
  - key: project-page
    path: src/frontend/project-page/index.tsx
  - key: agent-prompt
    path: prompts

permissions:
  scopes:
    - storage:app
    - read:jira-work
    - write:jira-work
    - read:space:confluence
    - read:page:confluence
    - write:page:confluence
  external:
    fetch:
      backend:
        - api.bitbucket.org
```

Forge variables, set per environment and never committed:

| Name | Encrypted | Value |
|---|---|---|
| `BITBUCKET_TOKEN` | yes | API token A (`read:repository:bitbucket`) |
| `BITBUCKET_WEBHOOK_SECRET` | yes | A random 32-byte hex string. Generate with `openssl rand -hex 32` and paste it into the Bitbucket webhook too. |

### 3.3 Folder structure

```
tracebind/
├─ manifest.yml                    # coordinator-owned
├─ package.json  pnpm-lock.yaml  .npmrc (node-linker=hoisted)  tsconfig.json  vitest.config.ts
├─ .gitignore                      # node_modules, .env*, demo-repo/, coverage
├─ README.md                       # what it does, install, configure, demo
├─ prompts/
│  └─ agent.txt                    # Rovo agent prompt
├─ docs/
│  ├─ PLAN.md  SETUP.md  DEMO.md  SUBMISSION.md
├─ src/
│  ├─ index.ts                     # exports handlers only; coordinator-owned
│  ├─ shared/
│  │  ├─ types.ts                  # contracts from §3.4 (frozen after step 1)
│  │  ├─ errors.ts                 # TracebindError, toUserMessage, Result helpers
│  │  ├─ config.ts                 # reads process.env, throws clear errors when missing
│  │  └─ log.ts                    # structured log(event, fields); never logs tokens or bodies
│  ├─ clients/
│  │  ├─ bitbucket.ts              # fetch to api.bitbucket.org
│  │  ├─ jira.ts                   # requestJira, asApp | asUser
│  │  └─ confluence.ts             # requestConfluence, asApp
│  ├─ storage/
│  │  ├─ keys.ts                   # every KVS key builder in one place
│  │  ├─ commits.ts
│  │  └─ settings.ts
│  ├─ scanner/
│  │  ├─ extract-keys.ts           # pure
│  │  ├─ classify.ts               # pure, given project keys and bulkfetch result
│  │  ├─ scan-range.ts             # fetch → classify → save
│  │  ├─ webhook.ts                # HMAC verify, parse, enqueue
│  │  ├─ worker.ts                 # queue consumer
│  │  └─ backfill.ts
│  ├─ ranking/
│  │  ├─ tokenize.ts  heuristic.ts # pure
│  │  ├─ llm.ts                    # prompt build, call, parse and validate
│  │  └─ suggest.ts                # suggestForCommit(): shortlist → LLM → fallback → cache
│  ├─ rovo/
│  │  └─ actions.ts                # suggestIssueAction, listUntrackedAction
│  ├─ linking/
│  │  ├─ remote-link.ts
│  │  ├─ createmeta.ts             # pure field mapping + client calls
│  │  ├─ adf.ts                    # plain text → ADF doc
│  │  └─ create-issue.ts
│  ├─ report/
│  │  ├─ build-report.ts           # pure: records → storage-format XHTML
│  │  └─ publish-report.ts
│  ├─ resolvers/
│  │  └─ index.ts                  # @forge/resolver definitions; thin, calls modules above
│  └─ frontend/project-page/
│     ├─ index.tsx                 # Tabs: Untracked · Ignored · Resolved · Settings
│     ├─ CommitTable.tsx
│     ├─ LinkModal.tsx
│     ├─ CreateTicketModal.tsx
│     └─ SettingsTab.tsx
├─ test/                           # vitest; mirrors src/ for pure modules + mocked clients
└─ scripts/
   ├─ seed-data.ts                 # issues + 40 commits, deterministic
   ├─ seed-jira.ts                 # creates issues in SHOP via REST (token C)
   └─ seed-repo.ts                 # builds demo-repo/ with backdated commits and pushes (token B)
```

### 3.4 Contracts (write these in step 1 and freeze them; changes go through the coordinator)

```ts
// src/shared/types.ts
export type CommitStatus = 'linked' | 'mistyped' | 'nokey';
export type Resolution = 'open' | 'linked' | 'created' | 'ignored';

export interface RepoRef { workspace: string; slug: string }           // fullName = `${workspace}/${slug}`

export interface BbCommit {
  hash: string; message: string; date: string;                        // ISO
  authorName: string; parents: string[]; url: string;                 // html link
}

export interface CommitRecord {
  projectKey: string; repo: RepoRef; hash: string; shortHash: string;
  message: string; authorName: string; date: string; url: string; branch?: string;
  files: string[];                                                     // diffstat paths, max 50
  status: CommitStatus;
  validKeys: string[];                                                 // existing issue keys found
  badKeys: string[];                                                   // key-shaped tokens that don't resolve
  keyHint?: string;                                                    // likely intended key, e.g. SHOP-12 for SHPO-12
  resolution: Resolution; resolvedIssueKey?: string;
  resolvedBy?: string; resolvedAt?: string;                            // accountId, ISO
  suggestions?: SuggestionSet; scannedAt: string;
}

export interface Suggestion { issueKey: string; summary: string; confidence: number; reason: string } // 0-100, ≤120 chars
export interface SuggestionSet { items: Suggestion[]; source: 'llm' | 'heuristic'; createdAt: string }

export interface ScanJob { repo: RepoRef; include: string; exclude?: string; branch?: string; sinceDays?: number }

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface CommitRow {                                           // what the table renders
  id: string;                                                          // `${workspace}:${slug}:${hash}`
  shortHash: string; url: string; firstLine: string; authorName: string; date: string;
  status: CommitStatus; badKeys: string[]; keyHint?: string;
  topSuggestion?: Suggestion; resolution: Resolution; resolvedIssueKey?: string; repo: string;
}

export interface FormField {
  fieldId: string; name: string; required: boolean;
  kind: 'text' | 'paragraph' | 'number' | 'select' | 'multiselect' | 'labels' | 'date' | 'unsupported';
  options?: { id: string; label: string }[]; defaultValue?: string | string[];
}
```

KVS keys, all built in `src/storage/keys.ts`:

| Key | Value |
|---|---|
| `c:<PROJ>:<ws>:<slug>:<hash>` | `CommitRecord` |
| `h:<hash>` | `{ projectKey, workspace, slug }` (a pointer, used for short-hash lookup with `beginsWith`) |
| `repo:<ws>:<slug>` | `{ projectKey, connectedBy, connectedAt }` |
| `scan:<ws>:<slug>` | `{ lastHash?, lastScanAt?, lastError? }` |
| `report:<PROJ>` | `{ spaceKey, spaceId, parentPageId? }` |
| `report-page:<PROJ>:<isoWeek>` | `{ pageId }` |
| `cache:project-keys` | `{ keys: string[], at }` (refreshed after 1 hour) |

Resolver API (`src/resolvers/index.ts`). Every resolver returns `Result<T>`, and none of them throws to the UI.

| Resolver | Input | Output | Runs as |
|---|---|---|---|
| `getOverview` | none (project from context) | `{ projectKey, repos, counts, lastScanAt, isAdmin }` | app (+ user for admin check) |
| `listCommits` | `{ tab: 'untracked'\|'ignored'\|'resolved', cursor? }` | `{ rows: CommitRow[], nextCursor? }` | app |
| `getSuggestions` | `{ id, refresh? }` | `SuggestionSet` | app |
| `linkCommit` | `{ id, issueKey }` | `{ issueKey }` | **user** |
| `getCreateForm` | `{ id, issueTypeId? }` | `{ issueTypes, issueTypeId, fields: FormField[], jiraCreateUrl }` | **user** |
| `createTicket` | `{ id, issueTypeId, values }` | `{ issueKey }` | **user** |
| `ignoreCommit` / `restoreCommit` | `{ id }` | `{}` | app, after a user permission check |
| `connectRepo` / `disconnectRepo` | `{ workspace, slug }` | `{}` | admin only |
| `scanNow` | `{ workspace?, slug? }` | `{ queued: number }` | admin only |
| `getWebhookUrl` | none | `{ url }` | admin only |
| `saveReportSettings` | `{ spaceKey, parentPageId? }` | `{}` | admin only |
| `publishReportNow` | none | `{ pageUrl }` | admin only |

"Admin only" means `GET /rest/api/3/mypermissions?projectKey=<P>&permissions=ADMINISTER_PROJECTS` run `asUser`. Its error message is "Only project admins can change Tracebind settings."

### 3.5 Classification rules (`extract-keys.ts`, `classify.ts`)

1. Scan the commit message plus the branch name for tokens matching `/\b([A-Za-z][A-Za-z0-9_]{1,9})-(\d{1,6})\b/g`.
2. Skip merge commits (more than one parent).
3. For each token, with `prefix` uppercased:
   - If it's exactly uppercase and the prefix is a known project, check it in the bulkfetch result. If found, add it to `validKeys`. If not, add it to `badKeys` (that issue doesn't exist).
   - If it's lowercase or mixed case and the uppercase prefix is a known project: add it to `badKeys`, with `keyHint` = the uppercase key if that issue exists.
   - If the prefix is unknown but within Damerau-Levenshtein distance 1 of a known project key (SHPO, SOHP, SHP): add it to `badKeys`, with `keyHint` = `<known>-<n>` if that exists.
   - Otherwise drop it as noise (UTF-8, SHA-256, ISO-8601, RFC-7231).
4. Status: if `validKeys` is not empty, `linked`. Else if `badKeys` is not empty, `mistyped`. Else `nokey`.
5. When rescanning, keep the existing `resolution`, `resolved*` and `suggestions`, and refresh everything else.

### 3.6 Ranking (`ranking/`)

1. Candidates: `POST /search/jql` with `project = "<P>" AND statusCategory != Done ORDER BY updated DESC`, fields `summary`, `labels`, `components`, `issuetype`, `updated`, up to 100 issues.
2. Tokenize the commit's first line, body and file paths. Split on `/ . _ -` and camelCase, lowercase everything, drop stop words and tokens under 3 characters, and strip a trailing "s".
3. Heuristic score per issue:
   - 3 × the overlap between the commit tokens and the summary tokens
   - plus 2 × the overlap between the path tokens and the components and labels
   - plus a recency bonus (0 to 1, based on `updated`)
   - plus 10 if the issue key equals `keyHint`
   Keep the top 15.
4. LLM call (`claude-haiku-5-5`, `max_completion_tokens: 400`, no temperature):
   - The system prompt asks for JSON only: `{"suggestions":[{"issueKey","confidence","reason"}]}`.
   - The user message holds the commit, the paths, 4 KB of the diff, and the 15 candidates as `KEY | summary | labels`.
5. Validate the response:
   - Parse the JSON.
   - Keep only keys that are in the shortlist.
   - Clamp confidence to 0–100 and trim the reason to 120 characters.
   - Take 3 items.
   - If any of that fails, use the heuristic top 3, with confidence = round(100 × score / maxScore) capped at 85, and a reason like "Matches: session, auth, redirect".
6. Cache the result on the record. `refresh: true` recomputes it.

---

## Part 4: How the agents work

### 4.1 Roles
- **Coordinator (Opus, this chat).** Owns `manifest.yml`, `src/index.ts`, `src/shared/types.ts`, and git `main`. It spawns lanes, reviews each handoff, merges, runs the gates, pushes, and gives you deploy and test commands. It doesn't write feature code.
- **Lane agents (Sonnet).** `Agent` with `subagent_type: "general-purpose"`, `model: "sonnet"`, and `isolation: "worktree"` when lanes run at the same time. Your pstack config sets feature work to "sonnet high" and bug fixes to "sonnet medium".
- **Reviewer (Sonnet).** After each wave, `/code-review medium` on the merged diff, plus a check against the rules in §4.3.

### 4.2 Lane prompt template (the coordinator fills this in for each task card)

```
You are building one lane of Tracebind, a Forge app. Read docs/PLAN.md parts 3 and 4 in full,
then task card <ID> in part 5. Work only inside the files listed under "Owns".
Do not edit manifest.yml, src/index.ts or src/shared/types.ts. If you need a change there,
put it in your handoff under "Coordinator changes".
Run: pnpm typecheck && pnpm test (and forge lint if the card says so). Do not run forge deploy,
forge install, git push, or anything that touches a real Atlassian site.
Commit to your worktree branch with message "<ID>: <summary>".
Handoff (≤40 lines): files changed; coordinator changes (exact YAML / export lines);
verification output (last lines); anything you could not verify in the docs, with the URL you checked.
```

### 4.3 Code rules (every lane)
- TypeScript strict, with no `any`. Use named exports. Functions stay at about 30 lines or fewer, and each does one thing.
- No comments that restate the code. A comment only explains a non-obvious *why*.
- Errors:
  - Clients throw `TracebindError(code, userMessage)`.
  - Resolvers and actions catch the error and return `{ ok: false, error: userMessage }`.
  - Messages say what failed and how to fix it, for example "Bitbucket rejected the token (401). Check BITBUCKET_TOKEN has read:repository:bitbucket and hasn't expired, then run forge deploy."
- Never log tokens, request bodies, or full commit diffs. `log.ts` takes only an event name and safe fields.
- No secrets in code, tests or fixtures. Tests use fake tokens like `test-token`.
- UI labels use sentence case. Don't add badges or chips beyond the status lozenge.
- Mock `@forge/api`, `@forge/kvs`, `@forge/llm` and `@forge/events` with `vi.mock` in tests. Pure modules have no Forge imports.

### 4.4 Gates (coordinator, after every merge)
```
pnpm install --frozen-lockfile
pnpm typecheck        # tsc --noEmit
pnpm test             # vitest run
forge lint
git push origin main
git tag step-<n> && git push origin step-<n>   # only when a step is complete
```

---

## Part 5: Task cards, in waves

Rough timing: wave 1 Dec 12–13, wave 2 Dec 13–15, wave 3 Dec 15–17, wave 4 Dec 17–18, hardening Dec 19, deployment and demo Dec 20–21, with Dec 22 morning as buffer.

> Order change to approve: the seed script (step 7) is built in wave 2, alongside the scanner, because testing steps 2–6 needs the demo data. It's still delivered and documented as step 7.

### Wave 1: step 1, scaffold (1 agent, then the coordinator)

**Card 1A: scaffold** (sonnet, run alone, no worktree)
- Needs: you've run `forge login` (0.12).
- Steps:
  1. Sid runs `forge create -d app tracebind`, because it accepts the Developer Terms and registers the app. Sid picks UI Kit → Jira → the project page template. The agent then moves `app/*` into the repo root, keeping `docs/`.
  2. Switch to pnpm: delete `package-lock.json`, add `.npmrc` with `node-linker=hoisted` (Forge's bundler needs a flat `node_modules`), then run `pnpm install`.
  3. TypeScript: rename the files to `.ts` and `.tsx`, and add a strict `tsconfig.json` (`jsx: react-jsx`, `moduleResolution: bundler`, `noEmit`). Add `typescript`, `vitest`, `@types/node` and `tsx` as dev dependencies. Add the scripts `typecheck`, `test`, `seed:jira` and `seed:repo`.
  4. Add `@forge/kvs`, `@forge/resolver`, `@forge/react`, `@forge/bridge` and `@forge/api` as dependencies.
  5. Add `app.compatibility` (Jira required, Confluence optional) **before the first deploy**, plus the runtime `nodejs24.x` and `permissions.scopes: [storage:app, read:jira-work]`.
  6. Write `src/shared/{types,errors,config,log}.ts` from §3.4, and `src/storage/keys.ts`.
  7. Replace the template page with the Tracebind tab shell (Untracked, Ignored, Resolved, Settings). Each tab shows an empty state, and Settings shows the project key from context. Add a `getOverview` resolver that returns `{ projectKey, repos: [], counts: {}, isAdmin }`.
  8. Write `.gitignore` and a minimal `README.md`.
- Owns: everything (this is the only lane in the wave).
- Acceptance: `pnpm typecheck`, `pnpm test` (with one sample test for `keys.ts`) and `forge lint` all pass.
- The coordinator then: `git init -b main`, makes the first commit, runs `gh repo create sidkhuntia/tracebind --private --source . --push`, then tags `step-1`.

**Deploy and test step 1 (you):**
```
forge deploy
forge install --site <site>.atlassian.net --product jira
forge install --site <site>.atlassian.net --product confluence   # optional app; confirm the command on the app-compatibility page
```
Open Jira → SHOP → Apps (sidebar) → Tracebind. You should see four tabs and the "SHOP" project key in Settings.

### Wave 2: step 2 scanner, step 7 seed, step 3 ranking core (3 agents in parallel, worktrees)

**Card 2A: clients and storage** (sonnet high)
- Owns: `src/clients/*`, `src/storage/{commits,settings}.ts`, `test/clients/*`, `test/storage/*`.
- `bitbucket.ts`:
  - `listCommits(repo, { include, exclude?, sinceDays?, max = 500 })` follows `next` links with `pagelen=100` and stops at `max` or at `sinceDays`.
  - Also `getDiffstat(repo, hash)` (max 50 paths), `getDiff(repo, hash, maxBytes = 4096)`, and `getMainBranch(repo)`.
  - Bearer auth from `config.bitbucketToken()`. Map 401, 403, 404 and 429 to clear `TracebindError` messages.
- `jira.ts`:
  - `listProjectKeys()` (cached for 1 hour in KVS) and `bulkFetchIssues(keys)`, which chunks 100 at a time and returns `{ found: Map<key, {summary,status}>, missing }`.
  - Also `searchOpenIssues(projectKey)`, `getCreateMetaTypes`, `getCreateMetaFields`, `createIssue`, `createRemoteLink` and `hasProjectAdmin`.
  - Every function takes `as: 'app' | 'user'`.
- `confluence.ts`: `findSpaceId(key)`, `getPageVersion(id)`, `createPage(...)`, `updatePage(...)`.
- Storage:
  - `saveCommit` merges as described in §3.5 step 5 and writes the `h:` pointer.
  - Also `getCommitById(id)`, `findByHashPrefix(prefix, projectKey?)` (minimum 7 characters; returns "ambiguous" when more than one matches), `listByProject(projectKey, filter, cursor)` and `setResolution`.
  - Settings: `connectRepo`, `disconnectRepo`, `listConnectedRepos(projectKey?)`, `getProjectForRepo`, `get/setScanState`, `get/setReportSettings`.
- Verify:
  - The `consumer` module and the `@forge/events` `Queue` API at https://developer.atlassian.com/platform/forge/runtime-reference/async-events-api/ (exact YAML keys, max timeout, payload size).
  - The `@forge/llm` package signature.
  - Report both in the handoff.

**Card 2B: scanner** (sonnet high; can start once 2A's function signatures are stubbed. The coordinator pastes the 2A signatures into the prompt.)
- Owns: `src/scanner/*` and `test/scanner/*`.
- `extract-keys.ts` and `classify.ts` follow §3.5. They're pure, with table-driven tests covering at least 25 cases: valid, lowercase, transposed prefix, missing number, a nonexistent issue, UTF-8 and SHA-256 noise, a key only in the branch name, a merge commit, and several keys in one message.
- `scan-range.ts`: `scanRange(job: ScanJob)` → fetch commits → one `listProjectKeys` call → one `bulkFetchIssues` call for all tokens → diffstat for each non-linked commit → `saveCommit`. Returns `{ scanned, linked, mistyped, nokey }`.
- `webhook.ts`: `handleBitbucketWebhook(req)`
  - Read the header case-insensitively (`req.headers['x-hub-signature']?.[0]`).
  - Compute HMAC-SHA256 over `req.body` with `crypto.timingSafeEqual`. On failure return 401 with "Invalid signature".
  - Ignore events other than `repo:push` (`x-event-key` header) with 202.
  - Look up the project for the repo. If none, return 202 with "Repo not connected".
  - For each branch change, enqueue `{ repo, include: new.target.hash, exclude: old?.target.hash, branch: new.name }`, then return 202.
  - Use the test vector from the Bitbucket docs: secret `It's a Secret to Everybody`, body `Hello World!`, signature `sha256=a4771c39fbe90f317c7824e83ddef3caae9cb3d976c214ace1f2937e133263c9`.
- `worker.ts`: the queue consumer. It calls `scanRange` and records scan state or the last error.
- `backfill.ts`: for each connected repo, enqueue `{ include: mainBranch, sinceDays: 90 }` (or `exclude: lastHash` if one is known).
- Coordinator changes (expected): the `webtrigger`, `consumer` and `scheduledTrigger: daily-backfill` modules, the `external.fetch.backend` entry, the exports, and the resolvers `connectRepo`, `scanNow`, `getWebhookUrl` and `listCommits` (a thin version, with the Settings UI wired up by the coordinator or folded into 3B).

**Card 2C: seed demo data** (sonnet medium, fully independent)
- Owns: `scripts/*` and `docs/DEMO.md`.
- `seed-data.ts` is deterministic, with no randomness at run time.
  - The story is a shop API.
  - 15 Jira issues, for example "Login redirect loops when session expires", "Add rate limiting to checkout", "Cart total ignores discount codes", "Flaky test in orders export", "Upgrade Stripe SDK to v15", each with labels and components that match file paths.
  - 40 commits, with mixed authors (3 fake names) and dates spread over the last 21 days:
    - 18 linked (`SHOP-1`..`SHOP-15`)
    - 4 lowercase (`shop-3`)
    - 3 transposed (`SHPO-7`)
    - 2 that point at nonexistent issues (`SHOP-999`)
    - 1 key only in the branch name
    - 12 with no key, each clearly matching one issue by words and paths, for example "handle expired session in auth middleware" touching `src/auth/session.ts`
    - plus 2 noise commits ("bump deps", "fix typo in README") that should rank low
- `seed-jira.ts`:
  - Reads `JIRA_SITE`, `JIRA_EMAIL` and `JIRA_TOKEN` (token C) from `.env.seed`.
  - Creates the issues in `SHOP` and is idempotent: it skips issues whose summary already exists (search first).
  - Prints the key mapping and writes `scripts/.seed-map.json` (gitignored), so commit messages can reference the real keys. Jira assigns keys in order, and the script must not assume `SHOP-1` is free.
- `seed-repo.ts`:
  - Builds `demo-repo/` with real files (small TypeScript stubs under `src/auth`, `src/cart`, `src/checkout`, `src/orders`, `test/`).
  - Commits with backdated `GIT_AUTHOR_DATE` and `GIT_COMMITTER_DATE` and `--author`.
  - `shop-api` already has a `main` branch. Clone it and build on top. Never force-push.
  - Uses a few branches merged into `main` (so one key appears only in a branch name), then pushes using token B via a credential helper or `GIT_ASKPASS`. **The token must never be in the remote URL saved in `.git/config`.**
  - `--dry-run` prints the plan without pushing.
- Acceptance: `pnpm tsx scripts/seed-repo.ts --dry-run` prints 40 commits with the expected counts per category, and a unit test checks those counts.

**Card 2D: ranking core** (sonnet high, parallel; pure code only in this wave)
- Owns: `src/ranking/{tokenize,heuristic}.ts`, `src/ranking/llm.ts` (prompt build plus response parsing only, with no SDK call yet), and `test/ranking/*`.
- Implements §3.6 steps 2, 3 and 5, with tests: a known commit ranks its matching issue first in the seed-data fixtures for at least 10 of 12 no-key commits, invalid LLM JSON falls back, and a key outside the shortlist is dropped.

**Deploy and test step 2 (you, after the coordinator merges 2A, 2B and 2C):**
```
openssl rand -hex 32                      # copy it; it's your webhook secret
forge variables set --encrypt BITBUCKET_TOKEN           # paste token A when prompted
forge variables set --encrypt BITBUCKET_WEBHOOK_SECRET  # paste the hex string
forge deploy
forge install --upgrade --site <site>.atlassian.net --product jira
forge webtrigger create                   # pick the install and bitbucket-push; copy the URL
```
In Bitbucket, go to shop-api → Repository settings → Webhooks → Add webhook. Set the URL to the web trigger URL, the secret to the same hex string, and the trigger to Repository push.
In Jira, go to SHOP → Tracebind → Settings → Connect repo, enter `<workspace>/shop-api`, and click "Scan now".
```
cp .env.seed.example .env.seed            # fill in JIRA_SITE, JIRA_EMAIL, JIRA_TOKEN, BB_WORKSPACE, BB_TOKEN
pnpm seed:jira && pnpm seed:repo
forge logs --since 15m | tail -40
```
Expected: about 18 linked, 9 mistyped and 12 no-key commits in the scan state. In Bitbucket's webhook "View requests" log, the deliveries show `202`. Sending a request with a bad signature, `curl -X POST -H 'X-Hub-Signature: sha256=bad' <url>`, returns `401`.

### Wave 3: step 3 Rovo, step 4 project page, step 6 report builder (3 agents in parallel)

**Card 3A: suggestions and Rovo** (sonnet high)
- Owns: `src/ranking/suggest.ts`, the LLM call in `src/ranking/llm.ts`, `src/rovo/actions.ts`, `prompts/agent.txt`, and `test/rovo/*`.
- `suggestForCommit(record, { refresh })` follows §3.6 steps 1, 4 and 6.
- `suggestIssueAction(payload, context)`:
  - Resolve `projectKey` from the input, else from `payload.context.jira.projectKey`, else answer "Tell me which Jira project to search."
  - Find the commit by hash prefix ("ambiguous" and "not found" both get clear answers).
  - Return `{ commit: { shortHash, firstLine, repo, status, badKeys, keyHint }, suggestions, howToApply: "Open Jira → <P> → Tracebind to link it." }`.
- `listUntrackedAction` returns at most 20 rows plus a count.
- Agent prompt rules:
  - Never say a commit was linked. Always say a person must approve it in the Tracebind page.
  - Show the confidence as a percentage and the reason.
  - For mistyped keys, mention the likely intended key first.
- Coordinator changes: the `rovo:agent`, the two `action` modules, the `llm` module, the `agent-prompt` resource, and the exports.

**Card 3B: project page UI and read resolvers** (sonnet high)
- Owns: `src/frontend/project-page/*` (except `CreateTicketModal.tsx` and `LinkModal.tsx`, which belong to wave 4), and the read and settings resolvers in `src/resolvers/index.ts`.
- First verify the UI Kit component names at https://developer.atlassian.com/platform/forge/ui-kit/components/: `DynamicTable`, `Tabs`, `Lozenge`, `Modal`, `Form`/`useForm`, `Textfield`, `TextArea`, `Select`, `RadioGroup`, `SectionMessage`, `Spinner`, and `Link`.
- Untracked tab:
  - A table with the columns Commit (short hash, links to Bitbucket), Message (first line), Author, Date, Status, Suggested issue (top suggestion as "SHOP-4 · 82%", loaded on demand with a "Suggest" button so it doesn't bill for every row), and Actions.
  - Status uses a Lozenge: "No key", or "Mistyped: shop-3" with "Did you mean SHOP-3?".
  - Actions are "Link", "Create ticket" and "Ignore". Link and Create open stub modals until wave 4.
- The Ignored and Resolved tabs list rows, with "Restore" on ignored rows.
- Settings tab:
  - Connected repos, with Connect and Disconnect.
  - The webhook URL, with copy instructions.
  - "Scan now", and the last scan time or error.
  - The Confluence space key, saved with `saveReportSettings`.
  - "Publish report now", disabled until wave 4.
  - Non-admins see the values read-only.
- Errors show as a `SectionMessage` with the resolver's message, and loading shows a `Spinner`.

**Card 3C: report builder** (sonnet medium)
- Owns: `src/report/build-report.ts` and `test/report/*`.
- `buildReport(projectKey, records, weekOf)` returns `{ title, storageXhtml }`:
  - The title is "Tracebind: untracked work in SHOP, week of 2026-12-14".
  - A summary line with totals.
  - One section per repo, with a table of hash link, message, author, date, status and top suggestion.
  - A short "How to fix" line linking to the project page.
- Escape all user text as XHTML (test with `<script>`, `&` and quotes).

**Deploy and test step 3 (you):**
```
forge deploy                              # the llm module forces a major version
forge install --upgrade --site <site>.atlassian.net --product jira
```
In Jira, open Rovo chat → Browse agents → Tracebind → Enable. Ask "Suggest an issue for commit <short hash of a no-key commit>". You should get 3 issues with a percentage and a reason. Ask "Which commits in SHOP have no Jira issue?" to get the list.

**Deploy and test step 4 (you):** run `forge deploy`. Open SHOP → Tracebind. The Untracked tab shows about 21 rows. Click "Suggest" on a row to get the top issue and confidence. Ignore a row and it moves to the Ignored tab, and Restore brings it back.

### Wave 4: step 5 linking and create ticket, step 6 publishing (2 agents in parallel)

**Card 4A: link and create** (sonnet high)
- Owns: `src/linking/*`, `LinkModal.tsx`, `CreateTicketModal.tsx`, the write resolvers (`linkCommit`, `getCreateForm`, `createTicket`), and `test/linking/*`.
- `remote-link.ts`: `linkCommitToIssue(record, issueKey)` runs `asUser`:
  - First check the issue exists and the user can see it (`GET issue`).
  - Then `POST /remotelink` with:
    - `globalId: "tracebind:commit:<ws>/<slug>@<hash>"`
    - `relationship: "commit"`
    - `application: { type: "com.atlassian.bitbucket", name: "Bitbucket" }`
    - `object: { url, title: "<shortHash> <firstLine>", summary: "<ws>/<slug> · <author>" }`
  - Then `setResolution('linked')`.
  - If the remote link fails, the resolution doesn't change.
- `createmeta.ts`:
  - `toFormFields(meta)` maps `schema.type`, `schema.items` and `allowedValues` to a `FormField`. Required fields with `hasDefaultValue` are skipped, and so are `project`, `issuetype` and `reporter`.
  - Pick the issue type: "Task", else the first non-subtask type.
  - Pre-fill: summary = the first line of the commit (trimmed to 255 characters); description = the message body + "Commit: <url>" + changed files; labels = `["tracebind"]` if there's a labels field.
- `adf.ts` converts plain text to ADF paragraphs, with a link mark for the commit URL.
- `create-issue.ts`:
  - Builds `fields` from the form values and creates the issue `asUser`.
  - Then creates the remote link and calls `setResolution('created', key)`.
  - If the issue is created but the link fails, return ok with the issue key and the warning "Created SHOP-21, but couldn't add the commit link: <reason>. Use Link to retry."
- `LinkModal` shows the top 3 suggestions as radio options (with confidence and reason), plus "Another issue key" as a text field. Confirm reads "Link commit to SHOP-4".
- `CreateTicketModal`:
  - An issue type select that reloads the fields when changed.
  - The rendered fields, pre-filled.
  - Unsupported required fields show the message from part 2 #13, with a link to Jira's create screen.
  - Submit reads "Create ticket".
- Tests cover `toFormFields` with a create-meta fixture (with at least 8 field types), the ADF output, the remote-link body, and the partial-failure path.

**Card 4B: publish report** (sonnet medium)
- Owns: `src/report/publish-report.ts`, the `publishReportNow` resolver, and `test/report/publish*`.
- `publishWeeklyReport()`: for each project with report settings, take its open records and run `buildReport`.
  - If `report-page:<P>:<isoWeek>` exists, PUT with `version.number + 1`. Otherwise POST and store the page ID.
  - If Confluence isn't installed, or the space isn't found, record a clear error that Settings shows: "Confluence isn't installed for Tracebind on this site. Install it with forge install --product confluence." or "Space ENG wasn't found. Check the key in Settings."
- Coordinator changes: the `scheduledTrigger: weekly-report` module, the Confluence scopes, and the exports.

**Deploy and test step 5 (you):** run `forge deploy` (the first `asUser` call shows an "Allow access" prompt, which is expected). Pick a no-key row → Link → choose a suggestion → Confirm. Then open the issue: under links, the commit appears with a Bitbucket link. Link the same commit again and there's still only one link. Click Create ticket on a row: the required fields are pre-filled, and submitting creates `SHOP-n` with the commit link.

**Deploy and test step 6 (you):** run `forge deploy` and `forge install --upgrade ... --product confluence` (for the new scopes). Then Settings → space key `ENG` → Save → "Publish report now". A page "Tracebind: untracked work in SHOP, week of …" appears in ENG. Click again and the same page updates (its version goes up).

### Wave 5: hardening (Dec 19)
- **5A review** (sonnet): `/code-review medium` on `step-1..HEAD`, plus a checklist pass against §4.3: no `any`, no secrets, every resolver returns `Result`, every client error has a fix hint, and no Jira writes `asApp`. The coordinator applies the fixes.
- **5B docs** (sonnet medium):
  - `README.md`: one-paragraph pitch, how it works (the part 3.1 diagram), install, configure (variables, webhook, connect repo, report space), the scope list with the reason for each scope, and known limits (part 2).
  - `docs/DEMO.md`: a 3-minute demo script.
  - `docs/SUBMISSION.md`: a Devpost text draft.
- **5C edge cases** (sonnet medium):
  - An empty repo.
  - A repo connected to two projects (block it with "shop-api is already connected to OPS").
  - Token expired (a 401 shown in Settings).
  - LLM 429 (falls back to heuristic, with the label "Keyword match").
  - A webhook for a disconnected repo.

### Wave 6: deployment and submission (last, Dec 20–21; you run or approve every command)
```
forge variables set --encrypt -e production BITBUCKET_TOKEN
forge variables set --encrypt -e production BITBUCKET_WEBHOOK_SECRET
forge deploy -e production
forge install -e production --site <site>.atlassian.net --product jira
forge install -e production --site <site>.atlassian.net --product confluence
forge webtrigger create -e production     # update the Bitbucket webhook to the prod URL
```
- Developer console → Tracebind → Distribution → turn on sharing, and copy the install link for Devpost.
- Record the demo (DEMO.md), fill in Devpost, and add judges to the GitHub repo if the rules ask for it.
- Final tag: `v1.0.0`.

---

## Part 6: Risks

| Risk | Signal | Response |
|---|---|---|
| Rovo can't be turned on for the dev site | 0.3 fails | Start a Jira Standard trial on the site. If it still fails, demo the action logic through the page's "Suggest" button and show Rovo in a short clip from a trial site. |
| `consumer`/queue YAML differs from the plan | `forge lint` error in wave 2 | 2A verifies it first. Fallback: the web trigger calls `scanRange` directly, capped at 50 commits, with the backfill catching up. |
| The `forge install` command for optional Confluence differs | step 1 test | Check the "app-compatibility" install section. The fallback is the Install button in the developer console. |
| Bitbucket Bearer auth is rejected for REST | 401 in step 2 | Switch `bitbucket.ts` to Basic `email:token` with a `BITBUCKET_EMAIL` variable. That's a one-function change. |
| Running behind schedule | Wave 3 not merged by Dec 17 | Cut in this order: `list_untracked_commits`, then the Ignored and Resolved tabs (keep Restore), then report updates (POST only), then the multi-select and date field types. |

---

## Part 7: What the coordinator needs from you before wave 1

1. Approval of the module list (§3.2), the folder structure (§3.3), and the order change (seed in wave 2).
2. Part 0 done, through 0.12 at least. Tell the coordinator:
   - the site name (`<site>.atlassian.net`)
   - the Bitbucket workspace slug
   - whether Rovo turned on
   - and confirm the project key `SHOP` and space key `ENG`, or give your own.
3. That's all. Tokens stay with you. You type them into `forge variables set` prompts and `.env.seed` yourself.
