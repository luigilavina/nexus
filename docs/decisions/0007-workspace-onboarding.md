# ADR 0007: Prompt users to create a workspace after sign-in

- Status: Accepted
- Date: 2026-12-09

## Context

Registration creates an account, while workspace creation is a separate authenticated API operation. The product needs a clear first-sign-in path for accounts that do not yet belong to a workspace.

## Decision

Registration does not create a workspace or sign the user in. After signing in, the web app prompts a user with no workspace membership to create a private workspace. Workspace creation remains an explicit action using the authenticated workspace API.

## Consequences

- Accounts can exist before any project or workspace data is created.
- The first signed-in experience must check workspace membership and provide a workspace-creation form when none exists.
- The web onboarding flow uses the existing private workspace API and membership authorization.
- Shared workspaces, invitations, and workspace switching remain outside the individual-user MVP.
