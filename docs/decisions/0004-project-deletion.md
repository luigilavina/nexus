# ADR 0004: Permanently delete tasks with their project

- Status: Accepted
- Date: 2026-12-09

## Context

The project management flow includes project deletion. The product MVP does not include a trash or recovery feature, and a task without its project would not be accessible in the current product.

## Decision

- Deleting a project permanently deletes its tasks.
- When the task model is introduced, its workspace project foreign key must use `ON DELETE CASCADE`, and database integration tests must verify the cascade.
- The future web client must ask the user to confirm before it sends a project deletion request.
- Project deletion remains protected by session authentication and workspace membership.

## Consequences

- Project deletion cannot be undone through the application. The client confirmation is required to reduce accidental loss.
- The API currently deletes the project row. Task deletion becomes effective automatically when the task table is added with the required cascading foreign key.
- Soft deletion, archiving, and task recovery are outside the current MVP.
