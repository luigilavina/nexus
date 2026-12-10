import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma.service";
import type { Prisma } from "../generated/prisma/client";

interface TaskInput {
  title: string;
}

@Injectable()
export class TasksService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(
    workspaceId: string,
    projectId: string,
    input: unknown,
    userId: string,
  ) {
    const taskInput = this.parseInput(input);
    this.assertUuid(workspaceId, "Workspace");
    this.assertUuid(projectId, "Project");

    return this.prisma.client.$transaction(async (transaction) => {
      const project = await this.findAccessibleProject(
        transaction,
        workspaceId,
        projectId,
        userId,
      );

      return transaction.task.create({
        data: { projectId: project.id, title: taskInput.title },
        select: { id: true, projectId: true, title: true, createdAt: true },
      });
    });
  }

  async list(workspaceId: string, projectId: string, userId: string) {
    this.assertUuid(workspaceId, "Workspace");
    this.assertUuid(projectId, "Project");

    return this.prisma.client.$transaction(async (transaction) => {
      const project = await this.findAccessibleProject(
        transaction,
        workspaceId,
        projectId,
        userId,
      );

      return transaction.task.findMany({
        where: { projectId: project.id },
        select: { id: true, projectId: true, title: true, createdAt: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
    });
  }

  private async findAccessibleProject(
    transaction: Prisma.TransactionClient,
    workspaceId: string,
    projectId: string,
    userId: string,
  ) {
    const project = await transaction.project.findFirst({
      where: {
        id: projectId,
        workspaceId,
        workspace: { memberships: { some: { userId } } },
      },
      select: { id: true },
    });

    if (!project) {
      throw new NotFoundException("Project not found.");
    }

    return project;
  }

  private parseInput(input: unknown): TaskInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid task data.");
    }

    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).some((field) => field !== "title") ||
      typeof fields.title !== "string"
    ) {
      throw new BadRequestException("Invalid task data.");
    }

    const title = fields.title.trim();
    if (title.length < 1 || title.length > 200) {
      throw new BadRequestException("Invalid task data.");
    }

    return { title };
  }

  private assertUuid(value: string, resource: "Workspace" | "Project"): void {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      )
    ) {
      throw new NotFoundException(`${resource} not found.`);
    }
  }
}
