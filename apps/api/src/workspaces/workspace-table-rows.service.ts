import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma.service";
import {
  evaluateFormula,
  type FormulaErrorCode,
} from "./workspace-table-formula-evaluator";

type RowValue = string | number | boolean;
type RowValues = Record<string, RowValue>;
type ColumnType = "TEXT" | "NUMBER" | "DATE" | "BOOLEAN";

interface TableColumnDefinition {
  id: string;
  type: ColumnType;
  formula: string | null;
}

interface TableRowInput {
  values: RowValues;
}

const MAX_BULK_ROWS = 100;

@Injectable()
export class WorkspaceTableRowsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(
    workspaceId: string,
    tableId: string,
    input: unknown,
    userId: string,
  ) {
    const rowInput = this.parseInput(input);
    this.assertId(workspaceId);
    this.assertId(tableId);

    return this.prisma.client.$transaction(async (transaction) => {
      const columns = await this.requireTableColumns(
        transaction,
        workspaceId,
        tableId,
        userId,
      );
      this.validateValues(rowInput.values, columns);

      const row = await transaction.tableRow.create({
        data: { tableId, values: rowInput.values },
        select: {
          id: true,
          tableId: true,
          values: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      return this.addFormulaValues(row, columns);
    });
  }

  async createBulk(
    workspaceId: string,
    tableId: string,
    input: unknown,
    userId: string,
  ) {
    const rowInputs = this.parseBulkInput(input);
    this.assertId(workspaceId);
    this.assertId(tableId);

    return this.prisma.client.$transaction(async (transaction) => {
      const columns = await this.requireTableColumns(
        transaction,
        workspaceId,
        tableId,
        userId,
      );
      for (const rowInput of rowInputs) {
        this.validateValues(rowInput.values, columns);
      }

      const createdRows = [];
      for (const rowInput of rowInputs) {
        createdRows.push(
          await transaction.tableRow.create({
            data: { tableId, values: rowInput.values },
            select: {
              id: true,
              tableId: true,
              values: true,
              createdAt: true,
              updatedAt: true,
            },
          }),
        );
      }
      return createdRows.map((row) => this.addFormulaValues(row, columns));
    });
  }

  async list(workspaceId: string, tableId: string, userId: string) {
    this.assertId(workspaceId);
    this.assertId(tableId);

    return this.prisma.client.$transaction(async (transaction) => {
      const columns = await this.requireTableColumns(
        transaction,
        workspaceId,
        tableId,
        userId,
      );
      const rows = await transaction.tableRow.findMany({
        where: { tableId },
        select: {
          id: true,
          tableId: true,
          values: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      return rows.map((row) => this.addFormulaValues(row, columns));
    });
  }

  async update(
    workspaceId: string,
    tableId: string,
    rowId: string,
    input: unknown,
    userId: string,
  ) {
    const rowInput = this.parseInput(input);
    this.assertId(workspaceId);
    this.assertId(tableId);
    this.assertId(rowId);

    return this.prisma.client.$transaction(async (transaction) => {
      const columns = await this.requireTableColumns(
        transaction,
        workspaceId,
        tableId,
        userId,
      );
      this.validateValues(rowInput.values, columns);

      const row = await transaction.tableRow.findFirst({
        where: { id: rowId, tableId },
        select: { id: true },
      });
      if (!row) {
        throw new NotFoundException("Workspace table row not found.");
      }

      const updatedRow = await transaction.tableRow.update({
        where: { id: rowId },
        data: { values: rowInput.values },
        select: {
          id: true,
          tableId: true,
          values: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      return this.addFormulaValues(updatedRow, columns);
    });
  }

  async delete(
    workspaceId: string,
    tableId: string,
    rowId: string,
    userId: string,
  ): Promise<void> {
    this.assertId(workspaceId);
    this.assertId(tableId);
    this.assertId(rowId);

    await this.prisma.client.$transaction(async (transaction) => {
      await this.requireTableColumns(transaction, workspaceId, tableId, userId);
      const row = await transaction.tableRow.findFirst({
        where: { id: rowId, tableId },
        select: { id: true },
      });
      if (!row) {
        throw new NotFoundException("Workspace table row not found.");
      }

      await transaction.tableRow.delete({ where: { id: rowId } });
    });
  }

  private async requireTableColumns(
    transaction: Prisma.TransactionClient,
    workspaceId: string,
    tableId: string,
    userId: string,
  ): Promise<TableColumnDefinition[]> {
    const membership = await transaction.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { workspaceId: true },
    });

    if (!membership) {
      throw new NotFoundException("Workspace not found.");
    }

    const table = await transaction.customTable.findFirst({
      where: { id: tableId, workspaceId },
      select: {
        columns: { select: { id: true, type: true, formula: true } },
      },
    });

    if (!table) {
      throw new NotFoundException("Workspace table not found.");
    }

    return table.columns;
  }

  private parseInput(input: unknown): TableRowInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid table row data.");
    }

    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).some((field) => field !== "values") ||
      typeof fields.values !== "object" ||
      fields.values === null ||
      Array.isArray(fields.values)
    ) {
      throw new BadRequestException("Invalid table row data.");
    }

    const values = Object.create(null) as RowValues;
    for (const [columnId, value] of Object.entries(
      fields.values as Record<string, unknown>,
    )) {
      if (
        typeof value !== "string" &&
        typeof value !== "number" &&
        typeof value !== "boolean"
      ) {
        throw new BadRequestException("Invalid table row data.");
      }
      values[columnId] = value;
    }

    return { values };
  }

  private parseBulkInput(input: unknown): TableRowInput[] {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid table row batch.");
    }

    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).some((field) => field !== "rows") ||
      !Array.isArray(fields.rows) ||
      fields.rows.length < 1 ||
      fields.rows.length > MAX_BULK_ROWS
    ) {
      throw new BadRequestException(
        `A table row batch must contain between 1 and ${MAX_BULK_ROWS} rows.`,
      );
    }

    return fields.rows.map((row) => this.parseInput(row));
  }

  private validateValues(
    values: RowValues,
    columns: TableColumnDefinition[],
  ): void {
    const columnsById = new Map(columns.map((column) => [column.id, column]));

    for (const [columnId, value] of Object.entries(values)) {
      const column = columnsById.get(columnId);
      if (
        !column ||
        column.formula !== null ||
        !this.valueMatchesType(value, column.type)
      ) {
        throw new BadRequestException("Invalid table row data.");
      }
    }
  }

  private addFormulaValues<T extends { values: Prisma.JsonValue }>(
    row: T,
    columns: TableColumnDefinition[],
  ): T & {
    values: RowValues;
    formulaErrors?: Record<string, FormulaErrorCode>;
  } {
    const values = { ...(row.values as unknown as RowValues) };
    const formulaInputs: Record<string, number | null> = {};
    for (const column of columns) {
      if (column.formula !== null) {
        delete values[column.id];
      } else if (column.type === "NUMBER") {
        const value = values[column.id];
        formulaInputs[column.id] = typeof value === "number" ? value : null;
      }
    }

    const formulaErrors: Record<string, FormulaErrorCode> = {};
    for (const column of columns) {
      if (column.formula === null) continue;
      const result = evaluateFormula(column.formula, formulaInputs);
      if (result.error) {
        formulaErrors[column.id] = result.error;
      } else if (result.value !== null) {
        values[column.id] = result.value;
      }
    }

    return {
      ...row,
      values,
      ...(Object.keys(formulaErrors).length > 0 ? { formulaErrors } : {}),
    };
  }

  private valueMatchesType(value: RowValue, type: ColumnType): boolean {
    switch (type) {
      case "TEXT":
        return typeof value === "string";
      case "NUMBER":
        return typeof value === "number" && Number.isFinite(value);
      case "DATE":
        return this.isCalendarDate(value);
      case "BOOLEAN":
        return typeof value === "boolean";
    }
  }

  private isCalendarDate(value: RowValue): boolean {
    if (
      typeof value !== "string" ||
      !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
      return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
    );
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
