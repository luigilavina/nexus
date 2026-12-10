import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../prisma.service";
import type { Prisma } from "../generated/prisma/client";

interface ProjectInput {
  name: string;
}

@Injectable()
export class ProjectsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(workspaceId: string, input: unknown, userId: string) {
    const projectInput = this.parseInput(input);
    this.assertUuid(workspaceId);

    return this.prisma.client.$transaction(async (transaction) => {
      await this.requireMembership(transaction, workspaceId, userId);

      return transaction.project.create({
        data: { workspaceId, name: projectInput.name },
        select: { id: true, workspaceId: true, name: true, createdAt: true },
      });
    });
  }

  async list(workspaceId: string, userId: string) {
    this.assertUuid(workspaceId);

    return this.prisma.client.$transaction(async (transaction) => {
      await this.requireMembership(transaction, workspaceId, userId);

      return transaction.project.findMany({
        where: { workspaceId },
        select: { id: true, workspaceId: true, name: true, createdAt: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
    });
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

  private parseInput(input: unknown): ProjectInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid project data.");
    }

    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).some((field) => field !== "name") ||
      typeof fields.name !== "string"
    ) {
      throw new BadRequestException("Invalid project data.");
    }

    const name = fields.name.trim();
    if (name.length < 1 || name.length > 100) {
      throw new BadRequestException("Invalid project data.");
    }

    return { name };
  }

  private assertUuid(value: string): void {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      )
    ) {
      throw new NotFoundException("Workspace not found.");
    }
  }
}
