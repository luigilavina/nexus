# ADR 0003: Enforce private workspace access through membership

- Status: Accepted
- Date: 2026-12-09

## Context

NEX-011 introduces the first workspace resource. The product MVP is for individual use; shared workspaces and invitations are deferred. Workspace identifiers are client-visible, so possession of an ID cannot grant access.

## Decision

- Store a workspace and its memberships separately. A membership is unique for each workspace and user pair and is created atomically with the workspace.
- Require a valid server-side session for workspace creation and reads.
- Scope workspace lookup by both its ID and the authenticated user's membership. Return the same HTTP 404 response for a missing workspace and a workspace where the user is not a member.
- Require the configured web origin on the cookie-authenticated create route.
- Accept only a trimmed workspace name from 1 to 100 characters. Do not accept owner or membership identifiers from the request body.
- Do not create a workspace during registration. This ticket exposes explicit creation; workspace onboarding remains a separate product decision.

## Consequences

- Authorization is enforced in the API and database query, including when a user requests a workspace by ID.
- Workspace creation and the creator's membership either both persist or both roll back.
- The membership model supports explicit authorization checks while shared workspace behavior, invitations, and roles remain out of scope.
- Deleting a user or workspace cascades to its membership rows. Workspace deletion is not exposed by this ticket.
