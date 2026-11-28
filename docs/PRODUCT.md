# Nexus — Product vision

An intelligent workspace and productivity platform for individuals and small teams. Combine projects, tasks, calendar, customizable tables, analytics and AI-assisted workflows. The goal is a usable, deployed portfolio product that demonstrates engineering competence, not a clone of every feature in Notion or Excel.

## Modules
1. Identity: registration, login, password recovery, sessions, workspace membership and permissions. OAuth with Google/GitHub later.
2. Projects and tasks: projects, tasks, subtasks, status, priority, due dates, labels, assignees, Kanban, history and collaboration.
3. Calendar: daily/weekly/monthly views, events, reminders, recurrence and optional Google Calendar integration.
4. Analytics: task counts, completion rates, overdue items, activity over time and filters with SQL aggregations and charts.
5. Smart tables: typed customizable columns, rows, sorting, filtering, CSV import/export, basic formulas and charts. Not a full spreadsheet engine.
6. AI assistant: summarize work and suggest priorities; structured outputs and tool calling. Agent reads authorized tasks and calendar, proposes a schedule, requests explicit approval before mutations, validates actions and records an audit trail. RAG, embeddings, MCP and automations only after core functionality.

## MVP
Account and private workspace, project/task CRUD, status/priority/deadlines, basic Kanban, basic dashboard. A usable release before optional AI, spreadsheet and calendar complexity. All data access scoped to authenticated users/workspaces. Demo data is fictional.

## Product quality
Responsive UI, accessible controls, loading/error/empty states, reliable authorization, clear documentation, repeatable local setup, tests and a portfolio demo. Costs must be approved before cloud or AI API use.
