import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma.service";

const MAX_PROPOSAL_ACTIONS = 20;
const MAX_PROPOSAL_VERSION = 2_147_483_647;
const APPROVAL_TTL_MS = 15 * 60 * 1000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
type TaskPriority = "LOW" | "MEDIUM" | "HIGH";
type AgentDecision = "APPROVE" | "REJECT";

type AgentActionInput =
  | {
      actionType: "TASK_STATUS_UPDATE";
      taskId: string;
      status: TaskStatus;
    }
  | {
      actionType: "TASK_PRIORITY_UPDATE";
      taskId: string;
      priority: TaskPriority;
    }
  | { actionType: "TASK_DUE_DATE_SET"; taskId: string; dueDate: Date }
  | { actionType: "TASK_DUE_DATE_CLEAR"; taskId: string };

type StoredAgentAction = {
  actionType: AgentActionInput["actionType"];
  resourceId: string;
  taskStatus: TaskStatus | null;
  taskPriority: TaskPriority | null;
  dueDate: Date | null;
};

class AgentActionExecutionError extends Error {
  constructor(
    readonly action: StoredAgentAction | null,
    readonly outcomeCode: "VALIDATION_FAILED" | "FAILED" = "VALIDATION_FAILED",
    readonly expired = false,
  ) {
    super("Approved agent action could not be applied.");
  }
}

const AGENT_RUN_SELECT = {
  id: true,
  workspaceId: true,
  state: true,
  proposalVersion: true,
  expiresAt: true,
  createdAt: true,
  actions: {
    select: {
      position: true,
      actionType: true,
      resourceId: true,
      taskStatus: true,
      taskPriority: true,
      dueDate: true,
    },
    orderBy: { position: "asc" },
  },
} as const satisfies Prisma.AgentRunSelect;

type AgentRunView = Prisma.AgentRunGetPayload<{
  select: typeof AGENT_RUN_SELECT;
}>;

@Injectable()
export class AgentRunsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(workspaceId: string, input: unknown, userId: string) {
    const actions = this.parseInput(input);
    this.assertUuid(workspaceId, "Workspace");

    return this.prisma.client.$transaction(async (transaction) => {
      await this.requireMembership(transaction, workspaceId, userId);

      const taskIds = [...new Set(actions.map(({ taskId }) => taskId))];
      const accessibleTasks = await transaction.task.findMany({
        where: {
          id: { in: taskIds },
          project: { is: { workspaceId } },
        },
        select: { id: true },
      });

      if (accessibleTasks.length !== taskIds.length) {
        throw new NotFoundException("Task not found.");
      }

      const createdAt = new Date();
      const agentRun = await transaction.agentRun.create({
        data: {
          workspaceId,
          initiatorUserId: userId,
          state: "PENDING_APPROVAL",
          proposalVersion: 1,
          createdAt,
          expiresAt: new Date(createdAt.getTime() + APPROVAL_TTL_MS),
          actions: {
            create: actions.map((action, position) => ({
              position,
              actionType: action.actionType,
              resourceId: action.taskId,
              ...(action.actionType === "TASK_STATUS_UPDATE"
                ? { taskStatus: action.status }
                : {}),
              ...(action.actionType === "TASK_PRIORITY_UPDATE"
                ? { taskPriority: action.priority }
                : {}),
              ...(action.actionType === "TASK_DUE_DATE_SET"
                ? { dueDate: action.dueDate }
                : {}),
            })),
          },
          auditEvents: {
            create: {
              proposalVersion: 1,
              actorType: "USER",
              actorUserId: userId,
              eventType: "PROPOSAL_CREATED",
              outcomeCode: "ACCEPTED",
              occurredAt: createdAt,
            },
          },
        },
        select: AGENT_RUN_SELECT,
      });

      return this.serialize(agentRun);
    });
  }

  async getById(workspaceId: string, runId: string, userId: string) {
    this.assertUuid(workspaceId, "Workspace");
    this.assertUuid(runId, "Agent proposal");

    const agentRun = await this.prisma.client.$transaction(
      async (transaction) => {
        await this.requireMembership(transaction, workspaceId, userId);

        return transaction.agentRun.findFirst({
          where: { id: runId, workspaceId },
          select: AGENT_RUN_SELECT,
        });
      },
    );

    if (!agentRun) {
      throw new NotFoundException("Agent proposal not found.");
    }

    return this.serialize(agentRun);
  }

  async decide(
    workspaceId: string,
    runId: string,
    input: unknown,
    userId: string,
    decision: AgentDecision,
  ) {
    const proposalVersion = this.parseDecisionInput(input);
    this.assertUuid(workspaceId, "Workspace");
    this.assertUuid(runId, "Agent proposal");

    let executionAttempted = false;
    let failedAction: StoredAgentAction | null = null;
    try {
      const result = await this.prisma.client.$transaction(
        async (transaction) => {
          await this.requireMembership(transaction, workspaceId, userId);

          const agentRun = await transaction.agentRun.findFirst({
            where: { id: runId, workspaceId },
            select: {
              id: true,
              workspaceId: true,
              state: true,
              proposalVersion: true,
              expiresAt: true,
              actions: AGENT_RUN_SELECT.actions,
            },
          });

          if (!agentRun) {
            throw new NotFoundException("Agent proposal not found.");
          }
          if (agentRun.state !== "PENDING_APPROVAL") {
            throw new ConflictException(
              "Agent proposal is no longer pending approval.",
            );
          }
          if (agentRun.proposalVersion !== proposalVersion) {
            throw new ConflictException("Agent proposal version has changed.");
          }

          const now = new Date();
          if (agentRun.expiresAt <= now) {
            const expired = await transaction.agentRun.updateMany({
              where: {
                id: runId,
                workspaceId,
                state: "PENDING_APPROVAL",
                proposalVersion: agentRun.proposalVersion,
                expiresAt: { lte: now },
              },
              data: { state: "EXPIRED", updatedAt: now },
            });

            if (expired.count !== 1) {
              throw new ConflictException(
                "Agent proposal is no longer pending approval.",
              );
            }

            await transaction.agentAuditEvent.create({
              data: {
                workspaceId,
                agentRunId: runId,
                proposalVersion: agentRun.proposalVersion,
                actorType: "SYSTEM",
                eventType: "APPROVAL_EXPIRED",
                outcomeCode: "EXPIRED",
                occurredAt: now,
              },
            });

            return { expired: true as const };
          }

          const approved = await transaction.agentRun.updateMany({
            where: {
              id: runId,
              workspaceId,
              state: "PENDING_APPROVAL",
              proposalVersion,
              expiresAt: { gt: now },
            },
            data: {
              state: decision === "APPROVE" ? "APPROVED" : "REJECTED",
              updatedAt: now,
            },
          });

          if (approved.count !== 1) {
            throw new ConflictException(
              "Agent proposal is no longer pending approval.",
            );
          }

          await transaction.agentAuditEvent.create({
            data: {
              workspaceId,
              agentRunId: runId,
              proposalVersion,
              actorType: "USER",
              actorUserId: userId,
              eventType:
                decision === "APPROVE"
                  ? "APPROVAL_GRANTED"
                  : "APPROVAL_REJECTED",
              outcomeCode: decision === "APPROVE" ? "ACCEPTED" : "REJECTED",
              occurredAt: now,
            },
          });

          if (decision === "REJECT") {
            return {
              expired: false as const,
              response: {
                id: agentRun.id,
                workspaceId: agentRun.workspaceId,
                state: "REJECTED" as const,
                proposalVersion,
                expiresAt: agentRun.expiresAt.toISOString(),
              },
            };
          }

          const executingAt = new Date();
          const executing = await transaction.agentRun.updateMany({
            where: {
              id: runId,
              workspaceId,
              state: "APPROVED",
              proposalVersion,
              expiresAt: { gt: executingAt },
            },
            data: { state: "EXECUTING", updatedAt: executingAt },
          });
          if (executing.count !== 1) {
            throw new AgentActionExecutionError(agentRun.actions[0] ?? null);
          }
          executionAttempted = true;
          failedAction = agentRun.actions[0] ?? null;

          await transaction.agentAuditEvent.create({
            data: {
              workspaceId,
              agentRunId: runId,
              proposalVersion,
              actorType: "USER",
              actorUserId: userId,
              eventType: "EXECUTION_STARTED",
              outcomeCode: "ACCEPTED",
              occurredAt: executingAt,
            },
          });

          if (agentRun.actions.length === 0) {
            throw new AgentActionExecutionError(null);
          }

          for (const action of agentRun.actions) {
            failedAction = action;
            const actionAt = new Date();
            const current = await transaction.agentRun.updateMany({
              where: {
                id: runId,
                workspaceId,
                state: "EXECUTING",
                proposalVersion,
                expiresAt: { gt: actionAt },
              },
              data: { updatedAt: actionAt },
            });
            if (current.count !== 1) {
              throw new AgentActionExecutionError(
                action,
                "VALIDATION_FAILED",
                true,
              );
            }

            try {
              await this.requireMembership(transaction, workspaceId, userId);
            } catch (error) {
              if (error instanceof NotFoundException) {
                throw new AgentActionExecutionError(action);
              }
              throw error;
            }

            const taskUpdate = this.getTaskUpdate(action);
            if (!taskUpdate) {
              throw new AgentActionExecutionError(action);
            }

            const taskChanged = await transaction.task.updateMany({
              where: {
                id: action.resourceId,
                project: { is: { workspaceId } },
              },
              data: taskUpdate,
            });
            if (taskChanged.count !== 1) {
              throw new AgentActionExecutionError(action);
            }

            await transaction.agentAuditEvent.create({
              data: {
                workspaceId,
                agentRunId: runId,
                proposalVersion,
                actorType: "USER",
                actorUserId: userId,
                eventType: "ACTION_APPLIED",
                actionType: action.actionType,
                resourceType: "TASK",
                resourceId: action.resourceId,
                outcomeCode: "APPLIED",
                occurredAt: actionAt,
              },
            });
          }

          const appliedAt = new Date();
          const applied = await transaction.agentRun.updateMany({
            where: {
              id: runId,
              workspaceId,
              state: "EXECUTING",
              proposalVersion,
              expiresAt: { gt: appliedAt },
            },
            data: { state: "APPLIED", updatedAt: appliedAt },
          });
          if (applied.count !== 1) {
            throw new AgentActionExecutionError(
              agentRun.actions.at(-1) ?? agentRun.actions[0] ?? null,
              "VALIDATION_FAILED",
              true,
            );
          }

          return {
            expired: false as const,
            response: {
              id: agentRun.id,
              workspaceId: agentRun.workspaceId,
              state: "APPLIED" as const,
              proposalVersion,
              expiresAt: agentRun.expiresAt.toISOString(),
            },
          };
        },
        { isolationLevel: "Serializable" },
      );

      executionAttempted = false;
      failedAction = null;

      if (result.expired) {
        throw new ConflictException("Agent proposal has expired.");
      }

      return result.response;
    } catch (error) {
      if (error instanceof AgentActionExecutionError) {
        await this.recordActionExecutionFailure(
          workspaceId,
          runId,
          proposalVersion,
          userId,
          error,
        );
        throw new ConflictException("Agent proposal could not be applied.");
      }

      if (executionAttempted) {
        await this.recordActionExecutionFailure(
          workspaceId,
          runId,
          proposalVersion,
          userId,
          new AgentActionExecutionError(failedAction, "FAILED"),
        );
        throw new ConflictException("Agent proposal could not be applied.");
      }

      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2034"
      ) {
        throw new ConflictException(
          "Agent proposal is no longer pending approval.",
        );
      }

      throw error;
    }
  }

  private getTaskUpdate(
    action: StoredAgentAction,
  ): Prisma.TaskUpdateManyMutationInput | null {
    switch (action.actionType) {
      case "TASK_STATUS_UPDATE":
        return action.taskStatus ? { status: action.taskStatus } : null;
      case "TASK_PRIORITY_UPDATE":
        return action.taskPriority ? { priority: action.taskPriority } : null;
      case "TASK_DUE_DATE_SET":
        return action.dueDate ? { dueDate: action.dueDate } : null;
      case "TASK_DUE_DATE_CLEAR":
        return { dueDate: null };
      default:
        return null;
    }
  }

  private async recordActionExecutionFailure(
    workspaceId: string,
    runId: string,
    proposalVersion: number,
    userId: string,
    failure: AgentActionExecutionError,
  ): Promise<void> {
    await this.prisma.client.$transaction(
      async (transaction) => {
        const now = new Date();
        const run = await transaction.agentRun.findFirst({
          where: {
            id: runId,
            workspaceId,
            state: "PENDING_APPROVAL",
            proposalVersion,
          },
          select: { id: true, expiresAt: true },
        });
        if (!run) {
          throw new ConflictException(
            "Agent proposal is no longer pending approval.",
          );
        }

        const expired = failure.expired || run.expiresAt <= now;
        const changed = await transaction.agentRun.updateMany({
          where: {
            id: runId,
            workspaceId,
            state: "PENDING_APPROVAL",
            proposalVersion,
          },
          data: {
            state: expired ? "EXPIRED" : "FAILED",
            updatedAt: now,
          },
        });
        if (changed.count !== 1) {
          throw new ConflictException(
            "Agent proposal is no longer pending approval.",
          );
        }

        await transaction.agentAuditEvent.createMany({
          data: [
            {
              workspaceId,
              agentRunId: runId,
              proposalVersion,
              actorType: "USER",
              actorUserId: userId,
              eventType: "APPROVAL_GRANTED",
              outcomeCode: "ACCEPTED",
              occurredAt: now,
            },
            {
              workspaceId,
              agentRunId: runId,
              proposalVersion,
              actorType: "USER",
              actorUserId: userId,
              eventType: "EXECUTION_STARTED",
              outcomeCode: "ACCEPTED",
              occurredAt: now,
            },
            {
              workspaceId,
              agentRunId: runId,
              proposalVersion,
              actorType: "USER",
              actorUserId: userId,
              eventType: "ACTION_FAILED",
              actionType: failure.action?.actionType,
              resourceType: failure.action ? "TASK" : undefined,
              resourceId: failure.action?.resourceId,
              outcomeCode: failure.expired ? "EXPIRED" : failure.outcomeCode,
              occurredAt: now,
            },
            ...(expired
              ? [
                  {
                    workspaceId,
                    agentRunId: runId,
                    proposalVersion,
                    actorType: "SYSTEM" as const,
                    eventType: "APPROVAL_EXPIRED" as const,
                    outcomeCode: "EXPIRED" as const,
                    occurredAt: now,
                  },
                ]
              : []),
          ],
        });
      },
      { isolationLevel: "Serializable" },
    );
  }

  private async requireMembership(
    transaction: Prisma.TransactionClient,
    workspaceId: string,
    userId: string,
  ): Promise<void> {
    const membership = await transaction.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { workspaceId: true },
    });

    if (!membership) {
      throw new NotFoundException("Workspace not found.");
    }
  }

  private parseInput(input: unknown): AgentActionInput[] {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid agent proposal.");
    }

    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).length !== 1 ||
      !Object.hasOwn(fields, "actions") ||
      !Array.isArray(fields.actions) ||
      fields.actions.length === 0 ||
      fields.actions.length > MAX_PROPOSAL_ACTIONS
    ) {
      throw new BadRequestException("Invalid agent proposal.");
    }

    return fields.actions.map((action) => this.parseAction(action));
  }

  private parseDecisionInput(input: unknown): number {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid agent proposal decision.");
    }

    const fields = input as Record<string, unknown>;
    if (
      !this.hasExactKeys(fields, ["proposalVersion"]) ||
      typeof fields.proposalVersion !== "number" ||
      !Number.isSafeInteger(fields.proposalVersion) ||
      fields.proposalVersion < 1 ||
      fields.proposalVersion > MAX_PROPOSAL_VERSION
    ) {
      throw new BadRequestException("Invalid agent proposal decision.");
    }

    return fields.proposalVersion;
  }

  private parseAction(value: unknown): AgentActionInput {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new BadRequestException("Invalid agent proposal.");
    }

    const fields = value as Record<string, unknown>;
    if (
      typeof fields.actionType !== "string" ||
      typeof fields.taskId !== "string" ||
      !UUID_PATTERN.test(fields.taskId)
    ) {
      throw new BadRequestException("Invalid agent proposal.");
    }

    switch (fields.actionType) {
      case "TASK_STATUS_UPDATE":
        if (
          !this.hasExactKeys(fields, ["actionType", "taskId", "status"]) ||
          !this.isTaskStatus(fields.status)
        ) {
          throw new BadRequestException("Invalid agent proposal.");
        }
        return {
          actionType: "TASK_STATUS_UPDATE",
          taskId: fields.taskId,
          status: fields.status,
        };
      case "TASK_PRIORITY_UPDATE":
        if (
          !this.hasExactKeys(fields, ["actionType", "taskId", "priority"]) ||
          !this.isTaskPriority(fields.priority)
        ) {
          throw new BadRequestException("Invalid agent proposal.");
        }
        return {
          actionType: "TASK_PRIORITY_UPDATE",
          taskId: fields.taskId,
          priority: fields.priority,
        };
      case "TASK_DUE_DATE_SET":
        if (!this.hasExactKeys(fields, ["actionType", "taskId", "dueDate"])) {
          throw new BadRequestException("Invalid agent proposal.");
        }
        return {
          actionType: "TASK_DUE_DATE_SET",
          taskId: fields.taskId,
          dueDate: this.parseDate(fields.dueDate),
        };
      case "TASK_DUE_DATE_CLEAR":
        if (!this.hasExactKeys(fields, ["actionType", "taskId"])) {
          throw new BadRequestException("Invalid agent proposal.");
        }
        return {
          actionType: "TASK_DUE_DATE_CLEAR",
          taskId: fields.taskId,
        };
      default:
        throw new BadRequestException("Invalid agent proposal.");
    }
  }

  private hasExactKeys(
    fields: Record<string, unknown>,
    expectedKeys: string[],
  ): boolean {
    const keys = Object.keys(fields);
    return (
      keys.length === expectedKeys.length &&
      expectedKeys.every((key) => Object.hasOwn(fields, key))
    );
  }

  private isTaskStatus(value: unknown): value is TaskStatus {
    return value === "TODO" || value === "IN_PROGRESS" || value === "DONE";
  }

  private isTaskPriority(value: unknown): value is TaskPriority {
    return value === "LOW" || value === "MEDIUM" || value === "HIGH";
  }

  private parseDate(value: unknown): Date {
    if (
      typeof value !== "string" ||
      !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
      throw new BadRequestException("Invalid agent proposal.");
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    if (
      Number.isNaN(date.valueOf()) ||
      date.toISOString().slice(0, 10) !== value
    ) {
      throw new BadRequestException("Invalid agent proposal.");
    }

    return date;
  }

  private assertUuid(value: string, resource: string): void {
    if (!UUID_PATTERN.test(value)) {
      throw new NotFoundException(`${resource} not found.`);
    }
  }

  private serialize(agentRun: AgentRunView) {
    return {
      id: agentRun.id,
      workspaceId: agentRun.workspaceId,
      state: agentRun.state,
      proposalVersion: agentRun.proposalVersion,
      expiresAt: agentRun.expiresAt.toISOString(),
      createdAt: agentRun.createdAt.toISOString(),
      actions: agentRun.actions.map((action) => {
        const reference = {
          position: action.position,
          actionType: action.actionType,
          taskId: action.resourceId,
        };

        switch (action.actionType) {
          case "TASK_STATUS_UPDATE":
            if (!action.taskStatus) {
              throw new Error("Stored task status action was invalid.");
            }
            return { ...reference, status: action.taskStatus };
          case "TASK_PRIORITY_UPDATE":
            if (!action.taskPriority) {
              throw new Error("Stored task priority action was invalid.");
            }
            return { ...reference, priority: action.taskPriority };
          case "TASK_DUE_DATE_SET":
            if (!action.dueDate) {
              throw new Error("Stored task due date action was invalid.");
            }
            return {
              ...reference,
              dueDate: action.dueDate.toISOString().slice(0, 10),
            };
          case "TASK_DUE_DATE_CLEAR":
            return reference;
          default:
            throw new Error("Stored agent action type was invalid.");
        }
      }),
    };
  }
}
