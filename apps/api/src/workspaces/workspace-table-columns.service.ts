import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma.service";
import {
  getFormulaColumnReferences,
  parseFormulaExpression,
} from "./workspace-table-formula-evaluator";

const columnTypes = ["TEXT", "NUMBER", "DATE", "BOOLEAN"] as const;
type ColumnType = (typeof columnTypes)[number];

interface TableColumnInput {
  name: string;
  type: ColumnType;
  formula: string | null;
}

interface FormulaUpdateInput {
  formula: string | null;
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
      if (columnInput.formula !== null) {
        await this.validateFormulaReferences(
          transaction,
          tableId,
          columnInput.formula,
        );
      }
      return transaction.tableColumn.create({
        data: {
          tableId,
          name: columnInput.name,
          type: columnInput.type,
          formula: columnInput.formula,
        },
        select: {
          id: true,
          tableId: true,
          name: true,
          type: true,
          formula: true,
          createdAt: true,
        },
      });
    });
  }

  async updateFormula(
    workspaceId: string,
    tableId: string,
    columnId: string,
    input: unknown,
    userId: string,
  ) {
    const formulaInput = this.parseFormulaUpdate(input);
    this.assertId(workspaceId);
    this.assertId(tableId);
    this.assertId(columnId);

    return this.prisma.client.$transaction(async (transaction) => {
      await this.requireTableMembership(
        transaction,
        workspaceId,
        tableId,
        userId,
      );
      const column = await transaction.tableColumn.findFirst({
        where: { id: columnId, tableId },
        select: { id: true, type: true, formula: true },
      });
      if (!column) throw new NotFoundException("Table column not found.");
      if (column.type !== "NUMBER") {
        throw new BadRequestException("Invalid table column data.");
      }
      if (formulaInput.formula !== null) {
        if (column.formula === null) {
          throw new BadRequestException("Invalid table column data.");
        }
        await this.validateFormulaReferences(
          transaction,
          tableId,
          formulaInput.formula,
          columnId,
        );
      }

      return transaction.tableColumn.update({
        where: { id: columnId },
        data: { formula: formulaInput.formula },
        select: {
          id: true,
          tableId: true,
          name: true,
          type: true,
          formula: true,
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
          formula: true,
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
        (field) => field !== "name" && field !== "type" && field !== "formula",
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

    const formula = fields.formula ?? null;
    if (
      (formula !== null && typeof formula !== "string") ||
      (formula !== null && fields.type !== "NUMBER")
    ) {
      throw new BadRequestException("Invalid table column data.");
    }
    if (typeof formula === "string") this.assertValidFormula(formula);

    return { name, type: fields.type as ColumnType, formula };
  }

  private parseFormulaUpdate(input: unknown): FormulaUpdateInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid table column data.");
    }
    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).some((field) => field !== "formula") ||
      !(fields.formula === null || typeof fields.formula === "string")
    ) {
      throw new BadRequestException("Invalid table column data.");
    }
    if (typeof fields.formula === "string") {
      this.assertValidFormula(fields.formula);
    }
    return { formula: fields.formula as string | null };
  }

  private assertValidFormula(formula: string): void {
    try {
      parseFormulaExpression(formula);
    } catch {
      throw new BadRequestException("Invalid table column data.");
    }
  }

  private async validateFormulaReferences(
    transaction: Prisma.TransactionClient,
    tableId: string,
    formula: string,
    excludedColumnId?: string,
  ): Promise<void> {
    const references = getFormulaColumnReferences(formula);
    if (references.includes(excludedColumnId ?? "")) {
      throw new BadRequestException("Invalid table column data.");
    }
    if (references.length === 0) return;
    const columns = await transaction.tableColumn.findMany({
      where: { tableId, id: { in: references } },
      select: { id: true, type: true, formula: true },
    });
    if (
      columns.length !== references.length ||
      columns.some(
        (column) => column.type !== "NUMBER" || column.formula !== null,
      )
    ) {
      throw new BadRequestException("Invalid table column data.");
    }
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
