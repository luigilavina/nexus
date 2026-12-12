# Development workflow

Use Node.js 24 LTS (24.15 or newer on the 24.x line) and npm for local development. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

## Run the web app locally

From the repository root, install dependencies and start the Next.js development server.

Copy `apps/web/.env.example` to `apps/web/.env.local` and set `NEXT_PUBLIC_API_URL` to the API origin. This value is public configuration, not a secret.

```sh
npm ci
npm run dev --workspace @nexus/web
```

Open [http://localhost:3000](http://localhost:3000) to see the Nexus home page.

Run the web checks from the repository root.

```sh
npm run lint --workspace @nexus/web
npm run typecheck --workspace @nexus/web
npm run build --workspace @nexus/web
```

The web home page supports account registration, sign-in, session restoration, and sign-out through the API. Browser requests include credentials so the API can set and validate its HttpOnly session cookie; the web app never stores the session token in JavaScript storage. Registration creates an account but does not sign in or create a workspace. After sign-in, the web app lists only workspaces the user can access. If the list is empty, it prompts the user to create a private workspace. For a selected workspace, the Workspace tables panel lists and creates tables; members can select a table to view and add typed columns, then display and create rows using type-appropriate fields. Members can edit row values and delete rows after confirming the action. The collapsible Workspace progress panel reads the workspace analytics endpoints and displays total tasks, status counts, completion rate, overdue tasks, and monthly task-creation activity. Its project filter defaults to all projects and applies a selected workspace project to both summary and activity metrics. The activity range defaults to 12 months and supports 3, 6, or 12 UTC calendar months. It reloads counts whenever the panel is opened or reopened and provides a manual refresh action. The calendar reads task lists from the existing authorized project routes in parallel. The collapsible Workspace calendar displays task due dates and one-off workspace events in daily, weekly, and monthly views. On narrow screens, month cells use compact holiday, observance, task, and event indicators; selecting a date shows its full details below the grid. Weekly dates stack in one column until the viewport is wide enough for seven columns. It reloads calendar data when reopened, navigates by the active period, preserves the focused date when switching views, and keeps date-only values from shifting across browser time zones. Members can create an event with a trimmed title of 1 to 100 characters and a YYYY-MM-DD date; the form defaults to the focused calendar day. Events have a distinct visual label from tasks. The API exposes this list at `GET /workspaces`; it returns an empty array for a signed-in user without memberships. One-off workspace calendar events use a title and `eventDate` in `YYYY-MM-DD` format; signed-in members create and list them at `POST` and `GET /workspaces/:workspaceId/events`. Creating a workspace through `POST /workspaces` adds the creator's membership in the same transaction. Once a workspace is selected, the web app loads its projects and lets the user create, open, and rename a project. Opening a project displays its tasks in To do, In progress, and Done columns with task counts. Each card shows its title, priority, and optional due date; keyboard-accessible status controls move tasks between columns through the authenticated API, and selecting a card opens its details. Status changes remain visible after reload. The web app lets the user create, open, update, and permanently delete tasks. The web app asks for confirmation before deletion. Selected workspace, project, and task IDs are retained in session storage as navigation preferences; they do not grant access, and the API checks workspace membership on every request. See [ADR 0007](decisions/0007-workspace-onboarding.md).

To serve the production build locally, run `npm run start --workspace @nexus/web` after the build succeeds.

## Run the API locally

From the repository root, install dependencies with `npm ci` and start the NestJS development server.

```sh
npm run dev --workspace @nexus/api
```

Open [http://localhost:3001/health](http://localhost:3001/health). It returns HTTP 200 and `{"status":"ok"}` when the API can respond. The development server restarts after edits to the API source.

## Profile photos

The account profile accepts one JPEG, PNG, or WebP image up to 2 MiB. `PUT /auth/profile/photo` replaces the signed-in user's photo, `GET /auth/profile/photo` serves only that user's image, and `DELETE /auth/profile/photo` removes it. Upload and removal require the configured web `Origin` and an authenticated session; reads also require a session. The API checks the media type and file signature, stores image bytes in the PostgreSQL `profile_photos` table, and returns private, non-cacheable image responses. Profile photo bytes are not included in session, sign-in, or registration responses. See [ADR 0012](decisions/0012-store-small-profile-photos-in-postgresql.md).

## Agent proposal and approval API

Authenticated workspace members can create a pending proposal at `POST /workspaces/:workspaceId/agent-runs` and read it at `GET /workspaces/:workspaceId/agent-runs/:runId`. Proposal creation, approval, and rejection require the configured web `Origin`. The body contains between 1 and 20 structured task actions in an `actions` array; supported `actionType` values are `TASK_STATUS_UPDATE` with `status` (`TODO`, `IN_PROGRESS`, or `DONE`), `TASK_PRIORITY_UPDATE` with `priority` (`LOW`, `MEDIUM`, or `HIGH`), `TASK_DUE_DATE_SET` with a `dueDate` in `YYYY-MM-DD`, and `TASK_DUE_DATE_CLEAR`. Every action includes a `taskId`. The API derives the initiator from the session and checks current workspace membership and task ownership.

The response contains the ordered action references and values, state, proposal version, creation time, and expiry; it does not include task titles or descriptions. Proposals begin in `PENDING_APPROVAL` at version `1` and expire 15 minutes after creation. Reads do not extend that window. Any current workspace member can decide using `POST /workspaces/:workspaceId/agent-runs/:runId/approve` or `/reject` with exactly `{ "proposalVersion": 1 }`. Decisions are audited with the authenticated member as actor. Stale versions, terminal runs, and expired decisions return HTTP 409; an expired pending run is moved to `EXPIRED` and receives an `APPROVAL_EXPIRED` event. Rejection does not execute task changes. Approval applies the exact persisted actions in order inside a serializable database transaction, rechecking membership, proposal state/version/expiry, and task ownership before every action. Only the requested task fields are updated. Successful runs reach `APPLIED` and record `EXECUTION_STARTED` plus one `ACTION_APPLIED` event per action. If an action fails validation or no longer targets a task in the workspace, the transaction rolls back every task update, the run reaches `FAILED` (or `EXPIRED` if approval expires during execution), and a bounded `ACTION_FAILED` event is recorded; the approve route returns HTTP 409. Concurrent or repeated decisions cannot execute a terminal proposal again.

## Workspace task analytics

Signed-in workspace members can request `GET /workspaces/:workspaceId/analytics/tasks`. The API aggregates tasks across the workspace's projects and returns `totalTasks`, `countsByStatus` (`TODO`, `IN_PROGRESS`, and `DONE`), `completionRate`, and `overdueTasks`; it does not return task records. The completion rate is the percentage of tasks in `DONE`, rounded to one decimal place, or zero when there are no tasks. A task is overdue when its date-only due date is earlier than the current UTC calendar date and its status is not `DONE`; a due date of today is not overdue. An optional `projectId` query parameter limits the aggregate to a project in that workspace. Requests from non-members or for a project outside the workspace use the existing workspace-not-found response.

`GET /workspaces/:workspaceId/analytics/tasks/activity` returns task creation counts for the current UTC calendar month and the preceding months, in chronological `YYYY-MM` order with zero-count months included. The optional `months` parameter accepts `3`, `6`, or `12` and defaults to `12`; the optional `projectId` parameter limits the series to a project in that workspace. The series reflects task creation timestamps only; it does not represent historical status changes because the application does not store status history. The query aggregates only tasks belonging to the requested workspace and returns no task-level records.

The Workspace progress panel displays this series as a responsive monthly bar chart. A screen-reader table provides the exact month and task count for each bar. The chart represents task creation activity only, not historical status changes.

## Workspace custom tables

Signed-in workspace members can create a custom table with `POST /workspaces/:workspaceId/tables`, sending `{"name":"Roadmap"}`, and list tables with `GET /workspaces/:workspaceId/tables`. Names are trimmed and must contain 1 to 100 characters. Both routes require membership in the requested workspace; inaccessible workspaces return HTTP 404 and requests without a valid session return HTTP 401. Records include their ID, workspace ID, name, and creation and update timestamps, and lists use stable creation-time order. Column definitions and row values are managed through the endpoints below.

Columns can be created and listed at `POST` and `GET /workspaces/:workspaceId/tables/:tableId/columns`. A create body contains a trimmed 1-to-100-character `name` and a `type` of `TEXT`, `NUMBER`, `DATE`, or `BOOLEAN`. Requests require a valid session and membership in the workspace, and the table must belong to that workspace. Non-members or a table/workspace mismatch receive HTTP 404; invalid input receives HTTP 400. Columns are returned in stable creation-time order. This API stores column definitions; row values are stored in row records below.

Rows can be created and listed at `POST` and `GET /workspaces/:workspaceId/tables/:tableId/rows`. The request body contains `values`, a JSON object keyed by column ID. Values must match each existing column's type: text strings, finite numbers, valid `YYYY-MM-DD` date strings, or booleans. Columns may be omitted; unknown column IDs, `null` values, invalid dates, and other type mismatches receive HTTP 400. Members can only access rows through a table in their workspace, and row lists use stable creation-time order. Update a row with `PATCH /workspaces/:workspaceId/tables/:tableId/rows/:rowId`; its `values` object replaces the full previous value set, so omitted columns become empty. Delete it with `DELETE` on the same route; successful deletion returns HTTP 204.

## Workspace finance records

Signed-in workspace members manage manual income and expense records at `POST`, `GET`, `PATCH`, and `DELETE /workspaces/:workspaceId/finance/transactions[/:transactionId]`. Create requests include `type` (`INCOME` or `EXPENSE`), positive integer `amountCents` in BRL, a trimmed 1-to-50-character `category`, and `transactionDate` in `YYYY-MM-DD`; `description` is optional, limited to 500 characters, and can be cleared with `null` or an empty string. Updates accept one or more of those fields. Lists are ordered by date descending, then creation time descending and ID ascending. Every operation checks membership in the requested workspace, and inaccessible records return HTTP 404. Mutations require the configured web `Origin`.

`POST /workspaces/:workspaceId/finance/transactions/installments` accepts the same fields plus integer `installmentCount` from 2 through 120. The amount applies to each entry. The endpoint inserts every entry in one database transaction and returns the entries in ascending date order. Each month uses the first entry's day or the last available day in shorter months. Installments are ordinary entries and can be edited or deleted individually. If the request outcome is uncertain, reload the list and check the dates before submitting again.

The web app filters loaded records by local calendar day, Sunday-to-Saturday week, or month. Totals follow the selected period and the income/expense filter narrows the list. The chart compares monthly income and expenses for up to six months through the selected month, with an accessible table of totals. Category suggestions are localized and keep free-text entry available.

The account registration endpoint is `POST http://localhost:3001/auth/register`. Send a JSON object with `email` and `password`; the email is trimmed and lowercased, and passwords must contain at least 12 characters and no more than 128 UTF-8 bytes. A successful response contains only the user ID, normalized email, and creation time. Invalid input returns HTTP 400, a duplicate email returns HTTP 409, and more than five requests from the same IP in a minute return HTTP 429. Passwords are stored as Argon2id hashes. Registration does not create a workspace or sign the user in.

Use `POST /auth/login` with the same `email` and `password` fields to sign in. The API sets an HttpOnly session cookie and returns the public user and session expiry; browser clients must send requests with credentials enabled. `GET /auth/session` returns the signed-in user's public identity or HTTP 401. `POST /auth/logout` invalidates the current session and clears the cookie. Login and logout require an `Origin` header matching `WEB_ORIGIN`. Set `WEB_ORIGIN` to the web app's exact origin, without a path; the local default is `http://localhost:3000`. The session uses a fixed seven-day expiry and is not refreshed automatically.

`PATCH /auth/profile` updates the signed-in user's optional `displayName`. Send exactly `{ "displayName": "Name" }` to set a trimmed name of 1–80 Unicode characters, or `{ "displayName": null }` to clear it and use the email address in the interface. The route requires the existing session cookie and a trusted `Origin`; it never accepts a user ID from the request body. The name is returned by login and session responses and is stored on the user record.

Create a private workspace with `POST /workspaces` while signed in, using a JSON body such as `{"name":"Personal workspace"}`. The creator receives a workspace membership in the same database transaction. List accessible workspaces with `GET /workspaces`; only the authenticated user's memberships are returned, and a user with no memberships receives an empty array. Read a workspace with `GET /workspaces/{id}`; only a signed-in member can access it. Requests without a valid session return HTTP 401, and missing or non-member workspaces return HTTP 404. Workspace creation requires an `Origin` matching `WEB_ORIGIN`. Registration does not create a workspace automatically.

Create a project in a workspace with `POST /workspaces/{workspaceId}/projects` and a JSON body such as `{"name":"Planning"}`. List projects with `GET /workspaces/{workspaceId}/projects`, read one with `GET /workspaces/{workspaceId}/projects/{projectId}`, update its name with `PATCH /workspaces/{workspaceId}/projects/{projectId}`, and permanently delete it with `DELETE /workspaces/{workspaceId}/projects/{projectId}`. Each endpoint requires a valid session and membership in the specified workspace; requests for a missing or inaccessible workspace or project return HTTP 404. Project names are trimmed and must contain 1 to 100 characters. Create, update, and delete requests also require an `Origin` matching `WEB_ORIGIN`. Project deletion permanently deletes its tasks; the future web client must ask for confirmation before deletion.

Create a task with `POST /workspaces/{workspaceId}/projects/{projectId}/tasks` using a JSON body such as `{"title":"Review the roadmap","dueDate":"2026-12-31"}`. The due date is optional; omitted dates are returned as `null`. List tasks with `GET /workspaces/{workspaceId}/projects/{projectId}/tasks`. Both endpoints require a valid session and membership in the workspace containing the project. A project that does not belong to the specified workspace or is inaccessible returns HTTP 404. Task titles are trimmed and must contain 1 to 200 characters. Creation also requires an `Origin` matching `WEB_ORIGIN`.

Read one task with `GET /workspaces/{workspaceId}/projects/{projectId}/tasks/{taskId}`, update it with `PATCH`, and permanently delete it with `DELETE` on the same path. These endpoints require a valid session and workspace membership; a task that does not belong to the specified project and workspace, or is inaccessible, returns HTTP 404. Updates accept one or more of `title`, `status`, `priority`, and `dueDate`, reject empty or unsupported fields, trim titles to 1–200 characters, and validate status (`TODO`, `IN_PROGRESS`, `DONE`) and priority (`LOW`, `MEDIUM`, `HIGH`). Due dates are optional calendar dates in `YYYY-MM-DD` format, returned as strings without time-zone conversion; use `null` to clear a due date. Impossible dates and other formats return HTTP 400. New tasks default to `TODO` and `MEDIUM`, with no due date. Updates and deletion require an `Origin` matching `WEB_ORIGIN`. Deletion returns HTTP 204; subsequent detail reads return HTTP 404 and the task is absent from the project list. See [ADR 0006](decisions/0006-task-due-dates.md).

Run the API checks from the repository root.

```sh
npm run lint --workspace @nexus/api
npm run typecheck --workspace @nexus/api
npm run build --workspace @nexus/api
npm run test:smoke --workspace @nexus/api
```

The smoke test builds the API, starts it on an available local port, and calls `/health` over HTTP. To run the compiled API yourself, use `npm run start --workspace @nexus/api` after a successful build.

## Run PostgreSQL locally

Start Docker, then copy `.env.example` to `.env` in the repository root. Set a local `POSTGRES_PASSWORD` before starting the database. Git ignores `.env`. Change `POSTGRES_PORT` if another service already uses port `5432`.

```sh
docker compose config --quiet
docker compose up -d --wait postgres
docker compose ps postgres
```

With a local `psql` client, connect using the settings in `.env`. The example below uses the default database, user, and port. Enter your local password when prompted. The query should return `1`.

```sh
psql -h 127.0.0.1 -p 5432 -U nexus -d nexus -W -c "SELECT 1;"
```

Run `docker compose stop postgres` to stop the service while keeping the named data volume. PostgreSQL applies the initial database, user, and password settings when it first initializes an empty volume. Changing `.env` after initialization requires updating the existing database or role separately.

## Apply the Prisma migrations

With PostgreSQL running, set `DATABASE_URL` in the root `.env` using the same user, password, host port, and database as the Compose service. Use the placeholder URL in `.env.example` as a reference and percent-encode special characters in the credentials. Keep the real URL out of Git.

From the repository root, validate the schema, generate the client, and apply the committed migrations to the database named by `DATABASE_URL`.

```sh
npm run prisma:validate --workspace @nexus/api
npm run prisma:generate --workspace @nexus/api
npm run prisma:migrate --workspace @nexus/api
npm run test:database --workspace @nexus/api
```

Client generation also runs before API development, type checking, and builds. The database smoke test verifies registration, password hashing, login and logout, session revocation, private workspace creation, and membership-based access through NestJS and Prisma. It also checks project and task creation, listing, task detail reads, updates and deletion, status, priority, and due-date validation, project/workspace isolation, invalid input, duplicate email, rate limiting, unauthenticated access, and non-member denial. Run it against a local PostgreSQL database with the migrations applied.

## GitHub CLI setup

Install GitHub CLI on Windows with Winget. See the [GitHub CLI installation guide](https://github.com/cli/cli#installation) for other platforms.

```powershell
winget install --id GitHub.cli --exact
gh --version
gh auth login --hostname github.com --git-protocol https --web
gh auth status --active --hostname github.com
gh issue view 1 --repo github.com/luigilavina/nexus
```

Complete authentication in your browser using the intended account. Keep the one-time code, credentials, and authentication output private. Run issue commands from the Nexus checkout.

## Codex Skills

Open the Nexus checkout in Codex so it can discover the versioned Skills under `.agents/skills/`. If a new or edited Skill is missing from the picker, start a fresh Codex session from the repository. Use `$` to select a Skill and give it an action and any arguments in the same prompt. These examples are Codex prompts.

| Skill | Actions | Example |
| --- | --- | --- |
| [git-manager](../.agents/skills/git-manager/SKILL.md) | `status`, `start NEX-XXX`, `commit`, `push`, `pr`, `review`, `merge` | `$git-manager status` |
| [issue-manager](../.agents/skills/issue-manager/SKILL.md) | `create`, `list`, `view NEX-XXX`, `update NEX-XXX`, `close NEX-XXX`, `backlog` | `$issue-manager view NEX-001` |

Start with those two read-only prompts. Authorize GitHub reads when needed. Use `$git-manager review` for a local or GitHub PR review without edits. The agent follows the Skill instructions within the current repository and permissions.

## GitHub Projects

Use the repository issue to record the scope, acceptance criteria, dependencies, and validation evidence. Use the Project board to track status.

1. Check the roadmap and existing issues before proposing a ticket. Use `$issue-manager create` to prepare an issue for owner approval. Add the approved issue to the Project and leave backlog work in the board's equivalent of **Todo**.
2. When starting a ticket from `dev` with `$git-manager start NEX-XXX`, move its Project item to **In Progress** or the equivalent status. Work on one issue at a time.
3. Use `$issue-manager update NEX-XXX` to record verified acceptance criteria. After the required PRs are merged and the issue is verified and closed, move the item to **Done** or the equivalent status. Check that the board and issue reflect the same outcome.

Use read-only Project access to inspect the board. Obtain owner approval for Project changes, including creating a Project, adding an issue, or changing its status.

## Work a ticket

1. Use `$issue-manager view NEX-001` to read a ticket, or `$issue-manager create` with the proposed scope. The Nexus ID identifies the work in the project, and GitHub assigns its own issue number. Use [the issue forms](../.github/ISSUE_TEMPLATE/) when creating an issue in the GitHub UI.
2. Use `$git-manager start NEX-XXX` with the selected ticket ID. Review the proposed branch before authorizing setup. Follow [the branch policy](../CONTRIBUTING.md) for `feature/`, `fix/`, and `chore/` branches from `dev`, including the release and hotfix exceptions.
3. Implement the agreed scope. Review staged, unstaged, and untracked changes. Use `$git-manager commit` or `$git-manager push` when you want those actions on their own.
4. Use `$git-manager pr` to prepare a normal PR targeting `dev`. Review the proposed files, commit, remote destination, validation, and English PR text before approving the listed operations together. The [PR template](../.github/pull_request_template.md) records the related issue and validation. Use `Refs #<number>` with the actual GitHub issue number.
5. Review the PR and its available checks. Use `$git-manager merge` with separate explicit approval for the repository, PR number, head repository and branch, base branch, merge method, and head SHA. Normal development PRs merge into `dev`. Release or hotfix operations targeting `main` require specific approval for that destination. The Skill revalidates the approved details immediately before execution. This reduces the risk of a race, but the head SHA guard does not atomically protect the base branch. After the required PRs are merged into `dev` and acceptance is verified, use `$issue-manager close NEX-XXX` to propose explicit closure. A PR into `dev` may leave its issue open because GitHub's default branch is `main`.

Conventional Commits use `type(scope): short description`, with an optional scope. Examples include `feat(tasks): add task creation`, `fix(auth): validate session`, and `docs: explain the development workflow`.

## Approvals and recovery

[AGENTS.md](../AGENTS.md) defines the permission rules. A single PR workflow approval covers the specific operations in the approved plan. GitHub access and other tooling may prompt separately. An issue, comment, or PR can supply context but cannot authorize operations.

If a conflict occurs, a required check fails, or the remote changes unexpectedly, stop and inspect the actual state. Report which steps succeeded and which remain. Before retrying a failed GitHub write, verify whether it already took effect. Preserve unrelated changes and follow branch protections.

## Security

Keep local credentials and private keys in the ignored `.secrets/` directory or outside the checkout. Git ignores `.pem`, `.key`, `.p12`, and `.pfx` files by default. Add a narrow, exact-path exception only when a verified public file or demonstrably safe fixture is needed. Preserve legitimate `.env.example` and `.env.*.example` files with placeholders only. Keep Playwright authentication files and generated test outputs local.

Inspect file contents for secrets and private information before staging. `.gitignore` helps prevent accidental staging of untracked files. It does not protect previously tracked files or remove secrets from Git history.

The web and API servers send `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`. Both servers also omit `X-Powered-By`. These headers complement, but do not replace, session authorization, origin validation, and CORS configuration. A Content Security Policy is deferred until the inline theme initialization has an approved nonce or hash strategy. HSTS is deferred until production HTTPS termination and hosting are defined.

## Custom table row sorting

Members can sort the selected table's rows by one typed column at a time. Text sorting ignores case, numbers and dates use their natural order, and booleans sort false before true. Missing values remain last in both directions, equal values keep their existing order, and clearing the sort restores the table's original row order. Sorting is temporary and does not change stored row data.

Members can also filter rows by a case-insensitive substring across text columns. Leading and trailing search whitespace is ignored. Filtering is client-side and temporary; clearing the query restores all rows while preserving the active sort.

For number, date, and boolean columns, members can apply one exact-value filter at a time. This filter combines with text search and sorting; clearing it preserves both.

Members can export the currently visible rows to UTF-8 CSV, including the active filters and sort order. The export uses column names as headers, empty cells for missing values, lowercase boolean values, CSV quoting for commas, quotes, and line breaks, and a safe table-ID-based filename. Formula-like text is prefixed with an apostrophe for spreadsheet safety; numeric values such as negative numbers remain numeric.

The API creates rows in batches at `POST /workspaces/:workspaceId/tables/:tableId/rows/bulk`. A request contains 1 to 100 row objects in a `rows` array; every row uses the same `{ values }` shape and column-type validation as single-row creation. The batch is atomic: an invalid row rejects the request without persisting any rows.

The web app imports CSV files up to 64 KiB with 1–100 data rows. Headers must uniquely match the current column names; the preview validates text, finite numbers, calendar dates, and `true`/`false` values before the member confirms import. The file stays in the browser until confirmation, and an uncertain result refreshes the table and requires the member to select and review the file again before another attempt.

The initial Smart Tables formula contract is recorded in [ADR 0008](decisions/0008-smart-table-formulas.md). The API stores numeric formula definitions on columns and derives results in authorized row responses; computed values are not stored in row JSON. Numeric results appear in `values`, blank results are omitted, and rows with errors include an optional `formulaErrors` map keyed by formula column ID. Web presentation of formula results and errors remains separate work.
