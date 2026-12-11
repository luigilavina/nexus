import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma.service";

interface CustomTableInput {
  name: string;
}

@Injectable()
export class WorkspaceTablesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(workspaceId: string, input: unknown, userId: string) {
    const tableInput = this.parseInput(input);
    this.assertUuid(workspaceId);

    return this.prisma.client.$transaction(async (transaction) => {
      await this.requireMembership(transaction, workspaceId, userId);
      return transaction.customTable.create({
        data: { workspaceId, name: tableInput.name },
        select: {
          id: true,
          workspaceId: true,
          name: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    });
  }

  async list(workspaceId: string, userId: string) {
    this.assertUuid(workspaceId);

    return this.prisma.client.$transaction(async (transaction) => {
      await this.requireMembership(transaction, workspaceId, userId);
      return transaction.customTable.findMany({
        where: { workspaceId },
        select: {
          id: true,
          workspaceId: true,
          name: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
    });
  }

  async delete(workspaceId: string, tableId: string, userId: string) {
    this.assertUuid(workspaceId);
    this.assertUuid(tableId, "Table");

    const deleted = await this.prisma.client.customTable.deleteMany({
      where: {
        id: tableId,
        workspaceId,
        workspace: { is: { memberships: { some: { userId } } } },
      },
    });
    if (deleted.count !== 1) throw new NotFoundException("Table not found.");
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

  private parseInput(input: unknown): CustomTableInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid custom table data.");
    }

    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).some((field) => field !== "name") ||
      typeof fields.name !== "string"
    ) {
      throw new BadRequestException("Invalid custom table data.");
    }

    const name = fields.name.trim();
    if (name.length < 1 || name.length > 100) {
      throw new BadRequestException("Invalid custom table data.");
    }

    return { name };
  }

  private assertUuid(value: string, resource = "Workspace"): void {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      )
    ) {
      throw new NotFoundException(`${resource} not found.`);
    }
  }
}
