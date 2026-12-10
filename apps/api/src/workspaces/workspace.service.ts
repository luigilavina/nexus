import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma.service";

interface WorkspaceInput {
  name: string;
}

@Injectable()
export class WorkspaceService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(input: unknown, userId: string) {
    const workspaceInput = this.parseInput(input);

    return this.prisma.client.$transaction(async (transaction) => {
      const workspace = await transaction.workspace.create({
        data: { name: workspaceInput.name },
      });

      await transaction.workspaceMembership.create({
        data: { workspaceId: workspace.id, userId },
      });

      return { id: workspace.id, name: workspace.name };
    });
  }

  async getById(id: string, userId: string) {
    if (!this.isUuid(id)) {
      throw new NotFoundException("Workspace not found.");
    }

    const workspace = await this.prisma.client.workspace.findFirst({
      where: {
        id,
        memberships: { some: { userId } },
      },
      select: { id: true, name: true, createdAt: true },
    });

    if (!workspace) {
      throw new NotFoundException("Workspace not found.");
    }

    return workspace;
  }

  async list(userId: string) {
    return this.prisma.client.workspace.findMany({
      where: { memberships: { some: { userId } } },
      select: { id: true, name: true, createdAt: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  }

  async taskAnalytics(
    workspaceId: string,
    userId: string,
    projectId?: unknown,
  ) {
    if (!this.isUuid(workspaceId)) {
      throw new NotFoundException("Workspace not found.");
    }

    const todayUtc = new Date();
    todayUtc.setUTCHours(0, 0, 0, 0);

    return this.prisma.client.$transaction(async (transaction) => {
      const scope = await this.getAnalyticsScope(
        transaction,
        workspaceId,
        userId,
        projectId,
      );
      const where = {
        project: {
          is: {
            workspaceId,
            ...(scope.projectId ? { id: scope.projectId } : {}),
          },
        },
      };
      const [statusGroups, overdueTasks] = await Promise.all([
        transaction.task.groupBy({
          by: ["status"],
          where,
          _count: { _all: true },
        }),
        transaction.task.count({
          where: {
            ...where,
            status: { not: "DONE" },
            dueDate: { lt: todayUtc },
          },
        }),
      ]);

      const countsByStatus = {
        TODO: 0,
        IN_PROGRESS: 0,
        DONE: 0,
      };
      for (const group of statusGroups) {
        countsByStatus[group.status] = group._count._all;
      }

      const totalTasks = Object.values(countsByStatus).reduce(
        (total, count) => total + count,
        0,
      );

      return {
        totalTasks,
        countsByStatus,
        completionRate:
          totalTasks === 0
            ? 0
            : Number(((countsByStatus.DONE / totalTasks) * 100).toFixed(1)),
        overdueTasks,
      };
    });
  }

  async taskActivity(
    workspaceId: string,
    userId: string,
    projectId?: unknown,
    requestedMonths?: unknown,
  ) {
    if (!this.isUuid(workspaceId)) {
      throw new NotFoundException("Workspace not found.");
    }

    const months = this.parseActivityMonths(requestedMonths);
    const now = new Date();
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months + 1, 1),
    );
    const end = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
    );

    return this.prisma.client.$transaction(async (transaction) => {
      const scope = await this.getAnalyticsScope(
        transaction,
        workspaceId,
        userId,
        projectId,
      );
      const projectIdFilter = scope.projectId;

      const groups = await transaction.$queryRaw<
        { month: string; createdTasks: bigint }[]
      >`
        SELECT
          TO_CHAR(DATE_TRUNC('month', task.created_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
          COUNT(*)::bigint AS "createdTasks"
        FROM tasks AS task
        INNER JOIN projects AS project ON project.id = task.project_id
        WHERE project.workspace_id = ${workspaceId}::uuid
          AND (${projectIdFilter}::uuid IS NULL OR project.id = ${projectIdFilter}::uuid)
          AND task.created_at >= ${start}
          AND task.created_at < ${end}
        GROUP BY 1
        ORDER BY 1
      `;
      const countsByMonth = new Map(
        groups.map(({ month, createdTasks }) => [month, Number(createdTasks)]),
      );

      return Array.from({ length: months }, (_, index) => {
        const month = new Date(
          Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1),
        )
          .toISOString()
          .slice(0, 7);
        return { month, createdTasks: countsByMonth.get(month) ?? 0 };
      });
    });
  }

  private async getAnalyticsScope(
    transaction: Prisma.TransactionClient,
    workspaceId: string,
    userId: string,
    projectId: unknown,
  ) {
    const workspace = await transaction.workspace.findFirst({
      where: {
        id: workspaceId,
        memberships: { some: { userId } },
      },
      select: { id: true },
    });

    if (!workspace) {
      throw new NotFoundException("Workspace not found.");
    }

    if (projectId === undefined) return { projectId: null };
    if (typeof projectId !== "string" || !this.isUuid(projectId)) {
      throw new NotFoundException("Workspace not found.");
    }

    const project = await transaction.project.findFirst({
      where: { id: projectId, workspaceId: workspace.id },
      select: { id: true },
    });
    if (!project) {
      throw new NotFoundException("Workspace not found.");
    }

    return { projectId: project.id };
  }

  private parseActivityMonths(value: unknown): number {
    if (value === undefined) return 12;
    if (value === "3" || value === "6" || value === "12") {
      return Number(value);
    }
    throw new BadRequestException("Invalid analytics date range.");
  }

  private parseInput(input: unknown): WorkspaceInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid workspace data.");
    }

    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).some((field) => field !== "name") ||
      typeof fields.name !== "string"
    ) {
      throw new BadRequestException("Invalid workspace data.");
    }

    const name = fields.name.trim();
    if (name.length < 1 || name.length > 100) {
      throw new BadRequestException("Invalid workspace data.");
    }

    return { name };
  }

  private isUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    );
  }
}
