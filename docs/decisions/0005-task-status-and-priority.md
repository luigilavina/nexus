# ADR 0005: Use simple task status and priority values

- Status: Accepted
- Date: 2026-12-09

## Context

The v0.3 MVP needs stable status and priority values before task editing and Kanban behavior are implemented. The first release focuses on basic progress tracking for an individual user.

## Decision

- Support three task statuses: `TODO`, `IN_PROGRESS`, and `DONE`.
- Set new tasks to `TODO`.
- Support three priorities: `LOW`, `MEDIUM`, and `HIGH`.
- Set new tasks to `MEDIUM`.
- Keep due dates and their editing behavior as separate implementation decisions.

## Consequences

- These small fixed sets support a basic Kanban board and task prioritization without adding custom workflow configuration.
- API and database validation must reject values outside the supported sets when task editing is implemented.
- Additional statuses, priorities, or customization require a future product decision.
