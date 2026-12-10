import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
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

  async taskAnalytics(workspaceId: string, userId: string) {
    if (!this.isUuid(workspaceId)) {
      throw new NotFoundException("Workspace not found.");
    }

    const todayUtc = new Date();
    todayUtc.setUTCHours(0, 0, 0, 0);

    return this.prisma.client.$transaction(async (transaction) => {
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

      const where = { project: { is: { workspaceId: workspace.id } } };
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
