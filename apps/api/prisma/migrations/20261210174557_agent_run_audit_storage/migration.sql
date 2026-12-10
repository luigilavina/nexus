-- CreateEnum
CREATE TYPE "agent_run_state" AS ENUM ('draft', 'pending_approval', 'approved', 'executing', 'rejected', 'cancelled', 'expired', 'applied', 'failed');

-- CreateEnum
CREATE TYPE "agent_action_type" AS ENUM ('task_status_update', 'task_priority_update', 'task_due_date_set', 'task_due_date_clear');

-- CreateEnum
CREATE TYPE "agent_audit_event_type" AS ENUM ('proposal_created', 'proposal_versioned', 'approval_granted', 'approval_rejected', 'run_cancelled', 'approval_expired', 'execution_started', 'action_applied', 'action_failed');

-- CreateEnum
CREATE TYPE "agent_audit_outcome_code" AS ENUM ('not_applicable', 'accepted', 'rejected', 'cancelled', 'expired', 'invalid_state', 'validation_failed', 'applied', 'failed', 'unknown');

-- CreateEnum
CREATE TYPE "agent_actor_type" AS ENUM ('user', 'system');

-- CreateEnum
CREATE TYPE "agent_resource_type" AS ENUM ('task');

-- CreateTable
CREATE TABLE "agent_runs" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "initiator_user_id" UUID NOT NULL,
    "state" "agent_run_state" NOT NULL DEFAULT 'draft',
    "proposal_version" INTEGER NOT NULL DEFAULT 1,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "agent_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_run_actions" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "agent_run_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "action_type" "agent_action_type" NOT NULL,
    "resource_id" UUID NOT NULL,
    "task_status" "task_status",
    "task_priority" "task_priority",
    "due_date" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_run_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_audit_events" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "agent_run_id" UUID NOT NULL,
    "proposal_version" INTEGER NOT NULL,
    "actor_type" "agent_actor_type" NOT NULL,
    "actor_user_id" UUID,
    "event_type" "agent_audit_event_type" NOT NULL,
    "action_type" "agent_action_type",
    "resource_type" "agent_resource_type",
    "resource_id" UUID,
    "outcome_code" "agent_audit_outcome_code" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agent_runs_workspace_id_created_at_idx" ON "agent_runs"("workspace_id", "created_at");

-- CreateIndex
CREATE INDEX "agent_runs_workspace_id_state_expires_at_idx" ON "agent_runs"("workspace_id", "state", "expires_at");

-- CreateIndex
CREATE INDEX "agent_runs_initiator_user_id_created_at_idx" ON "agent_runs"("initiator_user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "agent_runs_id_workspace_id_key" ON "agent_runs"("id", "workspace_id");

-- CreateIndex
CREATE INDEX "agent_run_actions_workspace_id_agent_run_id_position_idx" ON "agent_run_actions"("workspace_id", "agent_run_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "agent_run_actions_agent_run_id_position_key" ON "agent_run_actions"("agent_run_id", "position");

-- CreateIndex
CREATE INDEX "agent_audit_events_workspace_id_occurred_at_idx" ON "agent_audit_events"("workspace_id", "occurred_at");

-- CreateIndex
CREATE INDEX "agent_audit_events_agent_run_id_occurred_at_idx" ON "agent_audit_events"("agent_run_id", "occurred_at");

-- CreateIndex
CREATE INDEX "agent_audit_events_actor_user_id_occurred_at_idx" ON "agent_audit_events"("actor_user_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_initiator_user_id_fkey" FOREIGN KEY ("initiator_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_run_actions" ADD CONSTRAINT "agent_run_actions_agent_run_id_workspace_id_fkey" FOREIGN KEY ("agent_run_id", "workspace_id") REFERENCES "agent_runs"("id", "workspace_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_audit_events" ADD CONSTRAINT "agent_audit_events_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_audit_events" ADD CONSTRAINT "agent_audit_events_agent_run_id_workspace_id_fkey" FOREIGN KEY ("agent_run_id", "workspace_id") REFERENCES "agent_runs"("id", "workspace_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_audit_events" ADD CONSTRAINT "agent_audit_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddConstraint
ALTER TABLE "agent_runs"
ADD CONSTRAINT "agent_runs_proposal_version_positive_check"
CHECK ("proposal_version" > 0);

-- AddConstraint
ALTER TABLE "agent_run_actions"
ADD CONSTRAINT "agent_run_actions_position_bounded_check"
CHECK ("position" BETWEEN 0 AND 19);

-- AddConstraint
ALTER TABLE "agent_run_actions"
ADD CONSTRAINT "agent_run_actions_shape_check"
CHECK (
    ("action_type" = 'task_status_update' AND "task_status" IS NOT NULL AND "task_priority" IS NULL AND "due_date" IS NULL)
    OR ("action_type" = 'task_priority_update' AND "task_status" IS NULL AND "task_priority" IS NOT NULL AND "due_date" IS NULL)
    OR ("action_type" = 'task_due_date_set' AND "task_status" IS NULL AND "task_priority" IS NULL AND "due_date" IS NOT NULL)
    OR ("action_type" = 'task_due_date_clear' AND "task_status" IS NULL AND "task_priority" IS NULL AND "due_date" IS NULL)
);

-- AddConstraint
ALTER TABLE "agent_audit_events"
ADD CONSTRAINT "agent_audit_events_proposal_version_positive_check"
CHECK ("proposal_version" > 0);

-- AddConstraint
ALTER TABLE "agent_audit_events"
ADD CONSTRAINT "agent_audit_events_actor_shape_check"
CHECK (
    ("actor_type" = 'user' AND "actor_user_id" IS NOT NULL)
    OR ("actor_type" = 'system' AND "actor_user_id" IS NULL)
);

-- AddConstraint
ALTER TABLE "agent_audit_events"
ADD CONSTRAINT "agent_audit_events_resource_shape_check"
CHECK (
    ("resource_type" IS NULL AND "resource_id" IS NULL)
    OR ("resource_type" IS NOT NULL AND "resource_id" IS NOT NULL)
);
