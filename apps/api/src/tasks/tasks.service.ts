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
  dueDate: Date | null;
}

type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
type TaskPriority = "LOW" | "MEDIUM" | "HIGH";

interface TaskUpdateInput {
  title?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: Date | null;
}

const taskStatuses = new Set<TaskStatus>(["TODO", "IN_PROGRESS", "DONE"]);
const taskPriorities = new Set<TaskPriority>(["LOW", "MEDIUM", "HIGH"]);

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

    const task = await this.prisma.client.$transaction(async (transaction) => {
      const project = await this.findAccessibleProject(
        transaction,
        workspaceId,
        projectId,
        userId,
      );

      return transaction.task.create({
        data: {
          projectId: project.id,
          title: taskInput.title,
          dueDate: taskInput.dueDate,
        },
        select: {
          id: true,
          projectId: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          createdAt: true,
        },
      });
    });

    return this.serializeTask(task);
  }

  async list(workspaceId: string, projectId: string, userId: string) {
    this.assertUuid(workspaceId, "Workspace");
    this.assertUuid(projectId, "Project");

    const tasks = await this.prisma.client.$transaction(async (transaction) => {
      const project = await this.findAccessibleProject(
        transaction,
        workspaceId,
        projectId,
        userId,
      );

      return transaction.task.findMany({
        where: { projectId: project.id },
        select: {
          id: true,
          projectId: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
    });

    return tasks.map((task) => this.serializeTask(task));
  }

  async read(
    workspaceId: string,
    projectId: string,
    taskId: string,
    userId: string,
  ) {
    this.assertTaskRouteIds(workspaceId, projectId, taskId);

    const task = await this.prisma.client.$transaction(async (transaction) => {
      const project = await this.findAccessibleProject(
        transaction,
        workspaceId,
        projectId,
        userId,
      );
      const task = await transaction.task.findFirst({
        where: { id: taskId, projectId: project.id },
        select: {
          id: true,
          projectId: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          createdAt: true,
        },
      });

      if (!task) {
        throw new NotFoundException("Task not found.");
      }

      return task;
    });

    return this.serializeTask(task);
  }

  async update(
    workspaceId: string,
    projectId: string,
    taskId: string,
    input: unknown,
    userId: string,
  ) {
    const taskInput = this.parseUpdateInput(input);
    this.assertTaskRouteIds(workspaceId, projectId, taskId);

    const task = await this.prisma.client.$transaction(async (transaction) => {
      const project = await this.findAccessibleProject(
        transaction,
        workspaceId,
        projectId,
        userId,
      );
      const updated = await transaction.task.updateMany({
        where: { id: taskId, projectId: project.id },
        data: taskInput,
      });

      if (updated.count === 0) {
        throw new NotFoundException("Task not found.");
      }

      return transaction.task.findUniqueOrThrow({
        where: { id: taskId },
        select: {
          id: true,
          projectId: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          createdAt: true,
        },
      });
    });

    return this.serializeTask(task);
  }

  async delete(
    workspaceId: string,
    projectId: string,
    taskId: string,
    userId: string,
  ): Promise<void> {
    this.assertTaskRouteIds(workspaceId, projectId, taskId);

    await this.prisma.client.$transaction(async (transaction) => {
      const project = await this.findAccessibleProject(
        transaction,
        workspaceId,
        projectId,
        userId,
      );
      const deleted = await transaction.task.deleteMany({
        where: { id: taskId, projectId: project.id },
      });

      if (deleted.count === 0) {
        throw new NotFoundException("Task not found.");
      }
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
      Object.keys(fields).some(
        (field) => !["title", "dueDate"].includes(field),
      ) ||
      typeof fields.title !== "string"
    ) {
      throw new BadRequestException("Invalid task data.");
    }

    const title = fields.title.trim();
    if (title.length < 1 || title.length > 200) {
      throw new BadRequestException("Invalid task data.");
    }

    const dueDate = Object.hasOwn(fields, "dueDate")
      ? this.parseDueDate(fields.dueDate)
      : null;

    return { title, dueDate };
  }

  private parseUpdateInput(input: unknown): TaskUpdateInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid task data.");
    }

    const fields = input as Record<string, unknown>;
    const keys = Object.keys(fields);
    if (
      keys.length === 0 ||
      keys.some(
        (field) => !["title", "status", "priority", "dueDate"].includes(field),
      )
    ) {
      throw new BadRequestException("Invalid task data.");
    }

    const result: TaskUpdateInput = {};
    if (Object.hasOwn(fields, "title")) {
      if (typeof fields.title !== "string") {
        throw new BadRequestException("Invalid task data.");
      }
      const title = fields.title.trim();
      if (title.length < 1 || title.length > 200) {
        throw new BadRequestException("Invalid task data.");
      }
      result.title = title;
    }

    if (Object.hasOwn(fields, "status")) {
      if (
        typeof fields.status !== "string" ||
        !taskStatuses.has(fields.status as TaskStatus)
      ) {
        throw new BadRequestException("Invalid task data.");
      }
      result.status = fields.status as TaskStatus;
    }

    if (Object.hasOwn(fields, "priority")) {
      if (
        typeof fields.priority !== "string" ||
        !taskPriorities.has(fields.priority as TaskPriority)
      ) {
        throw new BadRequestException("Invalid task data.");
      }
      result.priority = fields.priority as TaskPriority;
    }

    if (Object.hasOwn(fields, "dueDate")) {
      result.dueDate = this.parseDueDate(fields.dueDate);
    }

    return result;
  }

  private parseDueDate(value: unknown): Date | null {
    if (value === null) {
      return null;
    }

    if (
      typeof value !== "string" ||
      !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
      throw new BadRequestException("Invalid task data.");
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    if (
      Number.isNaN(date.valueOf()) ||
      date.toISOString().slice(0, 10) !== value
    ) {
      throw new BadRequestException("Invalid task data.");
    }

    return date;
  }

  private serializeTask<T extends { dueDate: Date | null }>(task: T) {
    return {
      ...task,
      dueDate: task.dueDate?.toISOString().slice(0, 10) ?? null,
    };
  }

  private assertTaskRouteIds(
    workspaceId: string,
    projectId: string,
    taskId: string,
  ): void {
    this.assertUuid(workspaceId, "Workspace");
    this.assertUuid(projectId, "Project");
    this.assertUuid(taskId, "Task");
  }

  private assertUuid(
    value: string,
    resource: "Workspace" | "Project" | "Task",
  ): void {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      )
    ) {
      throw new NotFoundException(`${resource} not found.`);
    }
  }
}
