# Architecture — initial proposal

A monorepo with a separately deployable web frontend and modular monolithic API. Start with Node.js 24 LTS and npm workspaces (proposed default); verify compatibility before scaffolding. English code identifiers.

- apps/web: Next.js, React, TypeScript, Tailwind CSS; introduce shadcn/ui, TanStack Query, React Hook Form, Zod and Recharts as needed.
- apps/api: NestJS, TypeScript, REST, Swagger/OpenAPI, Prisma and PostgreSQL. Organize by domain modules with controllers/services/DTOs and explicit authorization.
- packages/shared: only when genuinely shared contracts justify it.
- Docker Compose: PostgreSQL for local development; later Redis and BullMQ if background jobs warrant them.
- Tests: Jest/unit and integration tests for backend, Playwright for critical end-to-end flows. CI via GitHub Actions (lint, typecheck, tests, build).
- AI: provider abstraction, mocked implementation first, server-side credentials, validated structured tool calls, authorization per operation, user confirmation before writes, audit logging, bounded execution/cost and evaluation fixtures. Later pgvector/RAG and MCP where justified.
- AWS later: IAM least privilege, budget alerts, EC2 or ECS/ECR depending on deployment needs, RDS, S3, CloudWatch, Terraform. Select architecture after cost estimate; do not provision all services just to use them.

Proposed core entities: User, ProfilePhoto, Workspace, Membership, Project, Task, TaskLabel; later Event, CustomTable, Column, Row, AgentRun, AuditLog. Define actual schemas, relationships, constraints and migrations in database tickets. No production schema is finalized yet.

Security: password hashing with a modern password hashing algorithm; design session/token lifecycle and CSRF strategy before authentication implementation. Never trust client-supplied workspace IDs without checking membership. Parameterized queries, validated DTOs, sanitized errors, rate limits for sensitive endpoints, secrets outside source control. Keep architecture decisions in docs/decisions as they arise.
