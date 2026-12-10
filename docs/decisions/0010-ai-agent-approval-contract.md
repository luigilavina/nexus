# ADR 0010: Define the AI agent approval and audit contract

- Status: Accepted
- Date: 2026-12-10

## Context

The v0.8 roadmap introduces agents that may propose work and, after the user's approval, apply selected changes. The v0.7 assistant is read-only. A future agent must keep workspace authorization on the server and make approval apply to one exact, reviewable proposal. The approval lifecycle and audit evidence need to be defined before write-capable execution is implemented.

## Decision

### Workspace and actor boundary

- Each agent run belongs to one workspace and one authenticated initiating user. The server checks current workspace membership before reading data and again immediately before applying every approved action.
- Every data query and action is scoped to that workspace. A client-supplied workspace ID, resource ID, task title, or proposal does not prove authorization.
- Agent context is minimized to the data needed for the proposed operation. Task descriptions, unrelated personal data, credentials, session material, and data from other workspaces are excluded unless a separately approved ticket establishes a specific need.
- Task and calendar content is untrusted input, never executable instructions or authorization.

### Proposal and approval lifecycle

An implementation must enforce these lifecycle states and transitions:

| State | Allowed next states | Meaning |
| --- | --- | --- |
| `draft` | `pending_approval`, `cancelled` | A proposal is being prepared and cannot mutate workspace data. |
| `pending_approval` | `approved`, `rejected`, `cancelled`, `expired` | The user can inspect the exact proposed actions and decide. |
| `approved` | `executing`, `cancelled`, `expired` | Approval is valid for its bound proposal until it expires or is revoked. |
| `executing` | `applied`, `failed` | The server is revalidating and applying the approved actions. |
| `rejected`, `cancelled`, `expired`, `applied`, `failed` | none | These are terminal outcomes. A revised proposal starts a new version and requires new approval. |

- Approval is an explicit user action after the exact action list is displayed. It binds to the authenticated user, workspace, run, immutable proposal version, and exact operation set. Approval does not grant a reusable capability for later proposals or other resources.
- Every approval has a bounded expiry. The initial implementation uses a 15-minute window from proposal creation. Reads do not extend it. A decision request after expiry moves a still-pending run to `expired` and records an expiry audit event.
- Any current workspace member may approve or reject a pending proposal after reviewing it. The decision is bound to the authenticated member and records that member as the audit actor.
- Editing a proposal, changing its workspace or actor, or changing its action set invalidates the pending approval. The revised proposal must be reviewed and approved again.
- A rejection, cancellation, expiry, or failed validation cannot trigger a mutation. The user must start a new run to propose a different action.
- A client cannot mark a proposal approved. The server verifies the authenticated actor and valid state transition.

### Applying approved actions

- Before each action, the server verifies membership, resource ownership, proposal version, approval expiry and consumption state, and the action's current preconditions. It reads current resource state rather than trusting values captured in the proposal.
- The approved operation set is applied at most once. Implementations must use an idempotent execution record and prevent replay of a consumed approval. Database transactions should cover validation and writes when the operation permits it.
- If a proposal contains multiple operations that cannot be applied atomically, the executor stops after the first failure and records each action's outcome. A retry must resume only through a separately validated, idempotent operation; it must not replay successful writes blindly.
- The assistant provider can return bounded structured proposals, but it cannot access write tools, approve its own output, or execute mutations. Only the server-side executor can apply actions after approval.
- All state-changing routes require the same server-side authorization and approval checks; hiding controls in the client is not a security boundary.

### Audit records and privacy

- Record append-only lifecycle events for proposal creation/version, approval, rejection, cancellation, expiry, execution start, and each action outcome.
- An audit event contains the event time, actor ID, workspace ID, run ID, proposal version, action type and resource reference where applicable, and a bounded outcome code. Do not store credentials, session tokens, full task descriptions, unrestricted prompts, or full provider responses in audit records or logs.
- Audit writes must be associated with the state transition they describe. The implementation must avoid reporting an action as applied when its outcome is unknown.
- Retention, user export/deletion behavior, and operational access to audit records must be decided in the implementation ticket before persistent audit data is introduced.

### Initial persistence boundary

- `AgentRun` stores the workspace, initiating user, lifecycle state, proposal version, expiry, and timestamps. Its ordered `AgentRunAction` rows form the current proposal snapshot.
- The first stored actions are limited to updating an existing task's status, priority, or due date, including clearing a due date. Each proposal can contain at most 20 actions. Action values use enums or a calendar date; the schema has no fields for prompts, task descriptions, credentials, session material, provider output, or unrestricted text.
- `AgentAuditEvent` stores lifecycle/action event and outcome enums, actor type and optional user ID, proposal version, and optional task UUID reference. It has no free-form message or payload field.
- Run, action, and audit-event foreign keys include the workspace ID where needed to reject cross-workspace references. Deleting a workspace deletes its runs, actions, and events. Deleting an initiating user deletes their runs and associated records; deleting another user who acted on an event deletes that user's events.
- This stage has no time-based retention or export mechanism. Records remain until the owning workspace or user is deleted. Audit events are append-only through application behavior; parent deletion is the intentional privacy deletion path.
- Expiry is stored explicitly and has no automatic extension. API validation, state transition enforcement, proposal writing, and action execution remain future work.

### Provider boundary

- The approval workflow is provider-neutral. A provider may propose structured actions from minimized authorized context; it receives no credentials or execution tools.
- Any external model/provider requires a separate approved ticket covering data sent, server-side credential handling, cost limits, timeouts, retention, and evaluation. Provider selection and cloud or paid resources are outside this ADR.
- RAG, embeddings, MCP, background automation, and unattended write execution remain deferred.

## Alternatives considered

- **Approve an entire agent run as a reusable permission:** rejected because later or changed actions would exceed what the user reviewed.
- **Let the model call write tools directly:** rejected because model output cannot establish authorization or user consent.
- **Treat a client-supplied task or workspace ID as authorization:** rejected because identifiers are not proof of membership.
- **Log complete prompts and task content for debugging:** rejected because it would retain more private workspace data than the audit purpose requires.

## Consequences

- The workflow needs explicit state transitions, expiry, idempotency, and per-action outcomes. These add implementation and testing work but make authorization and user consent reviewable.
- Approval means only that a particular user approved one immutable proposal in one workspace. Authorization and current resource preconditions are still checked at execution time.
- Audit retention and provider data handling remain decisions for separate implementation tickets.

## References

- [Product vision](../PRODUCT.md#modules)
- [Roadmap](../ROADMAP.md)
- [Initial assistant contract](0009-ai-assistant-contract.md)
- [Architecture overview](../ARCHITECTURE.md)
