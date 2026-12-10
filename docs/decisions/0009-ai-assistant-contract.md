# ADR 0009: Define the initial AI assistant contract

- Status: Accepted
- Date: 2026-12-10

## Context

The v0.7 roadmap introduces an AI assistant with a mock implementation before any approved provider integration. The product scope starts with summaries and priority suggestions. The initial contract must fit the existing workspace authorization model and keep the assistant read-only.

## Decision

- The first assistant flow summarizes tasks in one workspace and suggests up to five tasks that may deserve attention. It does not create, edit, delete, schedule, or otherwise mutate data.
- The API authenticates the user and verifies workspace membership before reading any task or project data. The assistant receives only the already-authorized, minimized context needed for the request. It cannot request data from another workspace or access credentials, session material, or unrelated personal data.
- The first request accepts a workspace identifier and an optional supported locale (`pt-BR` or `en`), not a free-form prompt. Portuguese is the default. After authorization, the provider boundary receives at most 100 task facts containing the task ID, title trimmed to 200 characters, status, priority, and optional due date, along with the locale; descriptions and unrelated project data are excluded. It returns a structured result with a summary of at most 800 characters and up to five suggestions. Each suggestion contains an existing task ID from the request and a reason of at most 200 characters. Empty workspaces return a valid empty summary and no suggestions.
- A shared response validator checks output size, field types, and that every suggested task ID belongs to the authorized request context. Invalid output is rejected; raw provider responses and internal errors are not returned to users.
- The API adds `taskCount` from the authorized task facts and derives each displayed suggestion title from the same facts after provider output has passed validation. Titles are never accepted from the provider.
- The first provider is a deterministic local mock. It uses no external network, model, credential, or paid resource, and returns its summary and reasons in the supported locale. Tests use fixed fixtures and do not depend on nondeterministic model output.
- Request text and task names/descriptions are untrusted data, never instructions to the assistant or to the application. The initial flow exposes no tools and grants no write capability.
- The service returns safe, generic errors for unavailable or invalid assistant responses. It does not log task content, prompts, credentials, or full assistant output.
- Any external provider requires a separate approved ticket covering data sent, server-side credential handling, cost limits, timeouts, retention, and evaluation. Write-capable agents, explicit mutation approval, and audit records belong to the v0.8 agent workflow. RAG, embeddings, and MCP remain deferred.

## Alternatives considered

- **Call an external model in the first increment:** rejected because provider choice, data handling, credentials, and cost require separate approval and evaluation.
- **Let the assistant mutate tasks immediately:** rejected because the initial v0.7 assistant is read-only; write authorization and audit behavior belong to the later agent workflow.
- **Return unvalidated free-form text:** rejected because callers need a bounded, typed response and task references must be checked against authorized input.

## Consequences

- The mock and any later provider share the same validated output contract, allowing the UI and API tests to remain deterministic.
- Suggestions are advisory only. The user remains responsible for deciding whether to act on them.
- The initial scope cannot answer questions that require calendar data, cross-workspace context, external knowledge, or mutations.

## References

- [Product vision](../PRODUCT.md#modules)
- [Architecture overview](../ARCHITECTURE.md)
- [Roadmap](../ROADMAP.md)
