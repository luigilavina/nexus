import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma.service";

const columnTypes = ["TEXT", "NUMBER", "DATE", "BOOLEAN"] as const;
type ColumnType = (typeof columnTypes)[number];

interface TableColumnInput {
  name: string;
  type: ColumnType;
}

@Injectable()
export class WorkspaceTableColumnsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(
    workspaceId: string,
    tableId: string,
    input: unknown,
    userId: string,
  ) {
    const columnInput = this.parseInput(input);
    this.assertId(workspaceId);
    this.assertId(tableId);

    return this.prisma.client.$transaction(async (transaction) => {
      await this.requireTableMembership(
        transaction,
        workspaceId,
        tableId,
        userId,
      );
      return transaction.tableColumn.create({
        data: { tableId, name: columnInput.name, type: columnInput.type },
        select: {
          id: true,
          tableId: true,
          name: true,
          type: true,
          createdAt: true,
        },
      });
    });
  }

  async list(workspaceId: string, tableId: string, userId: string) {
    this.assertId(workspaceId);
    this.assertId(tableId);

    return this.prisma.client.$transaction(async (transaction) => {
      await this.requireTableMembership(
        transaction,
        workspaceId,
        tableId,
        userId,
      );
      return transaction.tableColumn.findMany({
        where: { tableId },
        select: {
          id: true,
          tableId: true,
          name: true,
          type: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
    });
  }

  private async requireTableMembership(
    transaction: Prisma.TransactionClient,
    workspaceId: string,
    tableId: string,
    userId: string,
  ): Promise<void> {
    const membership = await transaction.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { workspaceId: true },
    });

    if (!membership) {
      throw new NotFoundException("Workspace not found.");
    }

    const table = await transaction.customTable.findFirst({
      where: { id: tableId, workspaceId },
      select: { id: true },
    });

    if (!table) {
      throw new NotFoundException("Workspace table not found.");
    }
  }

  private parseInput(input: unknown): TableColumnInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid table column data.");
    }

    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).some(
        (field) => field !== "name" && field !== "type",
      ) ||
      typeof fields.name !== "string" ||
      typeof fields.type !== "string" ||
      !columnTypes.includes(fields.type as ColumnType)
    ) {
      throw new BadRequestException("Invalid table column data.");
    }

    const name = fields.name.trim();
    if (name.length < 1 || name.length > 100) {
      throw new BadRequestException("Invalid table column data.");
    }

    return { name, type: fields.type as ColumnType };
  }

  private assertId(value: string): void {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value,
      )
    ) {
      throw new NotFoundException("Workspace table not found.");
    }
  }
}
