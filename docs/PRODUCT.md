# Unfoldd product vision

An intelligent workspace and productivity platform for individuals and small teams. Combine projects, tasks, calendar, customizable tables, analytics and AI-assisted workflows. The goal is a usable, deployed portfolio product that demonstrates engineering competence, not a clone of every feature in Notion or Excel.

## Modules
1. Identity: registration, login, password recovery, sessions, profile display-name and photo management, workspace membership and permissions. OAuth with Google/GitHub later.
2. Projects and tasks: projects, tasks, subtasks, status, priority, due dates, labels, assignees, Kanban, history and collaboration.
3. Calendar: daily/weekly/monthly views, events, reminders, recurrence and optional Google Calendar integration.
4. Analytics: task counts, completion rates, overdue items, activity over time and filters with SQL aggregations and charts.
5. Smart tables: typed customizable columns, rows, sorting, filtering, CSV import/export, basic formulas and charts. Not a full spreadsheet engine.
6. AI assistant: summarize work and suggest priorities; structured outputs and tool calling. Agent reads authorized tasks and calendar, proposes a schedule, requests explicit approval before mutations, validates actions and records an audit trail. RAG, embeddings, MCP and automations only after core functionality.
7. Personal finance: manually record income and expenses in a private workspace, with a category, date, and optional description. The initial scope uses BRL and does not connect to banks or process payments.

## MVP

An individual can sign in, organize work into projects and tasks in a private workspace, and see how that work is progressing.

### User flows and acceptance criteria

| User flow | Acceptance criteria |
| --- | --- |
| Create an account and access a private workspace | A new user can register, sign in, access their private workspace, and sign out. After signing out, they must sign in again to access workspace data. A user without access to a workspace cannot read or modify its projects or tasks, including when requesting them by ID. |
| Manage projects | A signed-in user can create a project in their workspace, find it in the project list, open it, and edit it. The edits remain visible after a reload. After deleting a project, the user can no longer find it in the list or open it by ID. |
| Manage tasks | A signed-in user can create a task in a project, open it, and edit its status, priority, and due date. The saved values remain visible after a reload. After deleting the task, the user can no longer find it in the project or open it by ID. |
| Update progress in Kanban | A project board groups its tasks by status. Moving a task to another column updates its status in the task details, and the task stays in its new column after a reload. |
| Review progress in the dashboard | The dashboard shows the workspace's task count by status. An empty workspace shows zero tasks, and moving a task changes the corresponding counts when the dashboard is reopened. |

### Scope boundaries

The first release covers individual use and basic progress tracking. Shared workspaces, invitations, advanced collaboration, calendar features, customizable tables, advanced analytics, and AI-assisted workflows are deferred. Use fictional data in demos.

### Workspace onboarding

Registration creates an account only; it does not sign the user in or create a workspace. After signing in, a user without workspace membership is prompted to create a private workspace. See [ADR 0007](decisions/0007-workspace-onboarding.md).

Deleting a project permanently deletes its tasks. The web client must ask for confirmation before deletion. See [ADR 0004](decisions/0004-project-deletion.md).

Users can also permanently delete tasks, calendar events, spreadsheets, and spreadsheet rows after confirming in the web client. Deleting a spreadsheet deletes its columns and rows. Deletion requires access to the item's workspace.

### Account profile photos

Each account can keep one private JPEG, PNG, or WebP profile photo up to 2 MiB. Users can replace or remove it; the workspace uses the existing initials fallback when no photo is set. The API serves the photo only through the authenticated account and does not cache it. See [ADR 0012](decisions/0012-store-small-profile-photos-in-postgresql.md).

The calendar opens on the current date in the browser's time zone. Brazilian Portuguese and U.S. English calendars start their weeks on Sunday. The Brazilian event date field uses DD/MM/YYYY; the U.S. English field uses MM/DD/YYYY. Events use a calendar date without a time of day. After creating an event, the calendar moves to its saved date.

Built-in dates follow the selected locale: `pt-BR` displays Brazilian national holidays and selected observances; `en` displays U.S. federal holidays and selected observances. Observances are labeled separately from public holidays. U.S. federal observed dates apply to federal employee schedules and do not imply that every state, business, or employer is closed. Brazilian state and municipal holidays and employer-specific dates are not included. Built-in dates are read-only and do not create workspace events. The calendar uses the [Brazilian federal 2026 holiday schedule](https://legis.sigepe.gov.br/sigepe-bgp-ws-legis/legis-service/download/?id=0026440285-ALPDF), [Brazilian national holiday laws](https://www.planalto.gov.br/ccivil_03/leis/l0662.htm) and [Law 14,759/2023](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2023/lei/l14759.htm), and the [U.S. Office of Personnel Management federal holiday schedule](https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/).

### Task status and priority

Tasks use the statuses `TODO`, `IN_PROGRESS`, and `DONE`; new tasks default to `TODO`. Priorities are `LOW`, `MEDIUM`, and `HIGH`; new tasks default to `MEDIUM`. Task editing and Kanban interactions are defined in their implementation tickets. See [ADR 0005](decisions/0005-task-status-and-priority.md).

### Task due dates

Due dates are optional calendar dates in `YYYY-MM-DD` format. They have no time of day or time zone; new tasks have no due date, and clients clear a due date by setting it to `null`. See [ADR 0006](decisions/0006-task-due-dates.md).

### Personal finance

Finance stores manually entered income and expense records in the member's private workspace. Amounts are positive integer cents in BRL. Each record has a category and calendar date, with an optional description. Users can add a single entry or schedule a finite set of monthly entries at the same amount per occurrence, then edit or delete each entry separately. Totals follow the selected day, week, or month. The six-month chart includes scheduled entries in the months they belong to. Category suggestions are optional and users can enter their own. Bank connections, payment processing, open-ended recurrence, budgets, currency conversion, and tax advice are outside this scope.

Product scope and roadmap changes require owner approval.

## Product quality
Responsive UI, accessible controls, loading/error/empty states, reliable authorization, clear documentation, repeatable local setup, tests and a portfolio demo. Costs must be approved before cloud or AI API use.
