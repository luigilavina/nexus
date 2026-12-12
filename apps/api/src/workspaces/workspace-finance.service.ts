import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { FinanceTransactionType, Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma.service";

interface FinanceTransactionInput {
  type?: FinanceTransactionType;
  amountCents?: number;
  category?: string;
  transactionDate?: Date;
  description?: string | null;
}

@Injectable()
export class WorkspaceFinanceService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(workspaceId: string, input: unknown, userId: string) {
    const [record] = await this.createEntries(workspaceId, input, userId, 1);
    return record;
  }

  async createInstallments(workspaceId: string, input: unknown, userId: string) {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid finance transaction data.");
    }
    const { installmentCount, ...entry } = input as Record<string, unknown>;
    if (
      typeof installmentCount !== "number" ||
      !Number.isInteger(installmentCount) ||
      installmentCount < 2 ||
      installmentCount > 120
    ) {
      throw new BadRequestException("Installment count must be from 2 to 120.");
    }
    return this.createEntries(workspaceId, entry, userId, installmentCount);
  }

  private async createEntries(
    workspaceId: string,
    input: unknown,
    userId: string,
    count: number,
  ) {
    this.assertUuid(workspaceId);
    const transactionInput = this.parseInput(input, false);
    const {
      type,
      amountCents,
      category,
      transactionDate,
      description,
    } = transactionInput;
    if (
      type === undefined ||
      amountCents === undefined ||
      category === undefined ||
      transactionDate === undefined
    ) {
      throw new BadRequestException("Invalid finance transaction data.");
    }

    const data = Array.from({ length: count }, (_, offset) => {
      const due = new Date(transactionDate);
      due.setUTCDate(1);
      due.setUTCMonth(due.getUTCMonth() + offset);
      if (due.getUTCFullYear() > 9999) {
        throw new BadRequestException("Installments exceed the supported date range.");
      }
      const monthEnd = new Date(due);
      monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
      due.setUTCDate(Math.min(transactionDate.getUTCDate(), monthEnd.getUTCDate()));
      return {
          workspaceId,
          type,
          amountCents,
          category,
          transactionDate: due,
          description: description ?? null,
      };
    });

    return this.prisma.client.$transaction(async (transaction) => {
      await this.requireMembership(transaction, workspaceId, userId);
      const records = await transaction.financeTransaction.createManyAndReturn({
        data,
        select: this.selectFields,
      });
      return records
        .sort((left, right) => left.transactionDate.getTime() - right.transactionDate.getTime())
        .map((record) => this.serialize(record));
    });
  }

  async list(workspaceId: string, userId: string) {
    this.assertUuid(workspaceId);
    const records = await this.prisma.client.$transaction(
      async (transaction) => {
        await this.requireMembership(transaction, workspaceId, userId);
        return transaction.financeTransaction.findMany({
          where: { workspaceId },
          select: this.selectFields,
          orderBy: [
            { transactionDate: "desc" },
            { createdAt: "desc" },
            { id: "asc" },
          ],
        });
      },
    );
    return records.map((record) => this.serialize(record));
  }

  async update(
    workspaceId: string,
    transactionId: string,
    input: unknown,
    userId: string,
  ) {
    this.assertUuid(workspaceId);
    this.assertUuid(transactionId, "Finance transaction");
    const transactionInput = this.parseInput(input, true);

    const record = await this.prisma.client.$transaction(
      async (transaction) => {
        await this.requireMembership(transaction, workspaceId, userId);
        const existing = await transaction.financeTransaction.findFirst({
          where: { id: transactionId, workspaceId },
          select: { id: true },
        });
        if (!existing) {
          throw new NotFoundException("Finance transaction not found.");
        }
        return transaction.financeTransaction.update({
          where: { id: existing.id },
          data: transactionInput as Prisma.FinanceTransactionUpdateInput,
          select: this.selectFields,
        });
      },
    );
    return this.serialize(record);
  }

  async delete(workspaceId: string, transactionId: string, userId: string) {
    this.assertUuid(workspaceId);
    this.assertUuid(transactionId, "Finance transaction");

    const deleted = await this.prisma.client.financeTransaction.deleteMany({
      where: {
        id: transactionId,
        workspaceId,
        workspace: { is: { memberships: { some: { userId } } } },
      },
    });
    if (deleted.count !== 1) {
      throw new NotFoundException("Finance transaction not found.");
    }
  }

  private readonly selectFields = {
    id: true,
    workspaceId: true,
    type: true,
    amountCents: true,
    category: true,
    transactionDate: true,
    description: true,
    createdAt: true,
    updatedAt: true,
  } as const;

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

  private parseInput(input: unknown, partial: boolean): FinanceTransactionInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid finance transaction data.");
    }

    const fields = input as Record<string, unknown>;
    const allowedFields = new Set([
      "type",
      "amountCents",
      "category",
      "transactionDate",
      "description",
    ]);
    const keys = Object.keys(fields);
    if (
      keys.length === 0 ||
      keys.some((field) => !allowedFields.has(field)) ||
      (!partial &&
        ["type", "amountCents", "category", "transactionDate"].some(
          (field) => !Object.hasOwn(fields, field),
        ))
    ) {
      throw new BadRequestException("Invalid finance transaction data.");
    }

    const parsed: FinanceTransactionInput = {};
    if (Object.hasOwn(fields, "type")) {
      if (fields.type !== "INCOME" && fields.type !== "EXPENSE") {
        throw new BadRequestException("Invalid finance transaction data.");
      }
      parsed.type = fields.type;
    }
    if (Object.hasOwn(fields, "amountCents")) {
      const amountCents = fields.amountCents;
      if (
        typeof amountCents !== "number" ||
        !Number.isSafeInteger(amountCents) ||
        amountCents < 1 ||
        amountCents > 2_147_483_647
      ) {
        throw new BadRequestException("Invalid finance transaction data.");
      }
      parsed.amountCents = amountCents;
    }
    if (Object.hasOwn(fields, "category")) {
      if (typeof fields.category !== "string") {
        throw new BadRequestException("Invalid finance transaction data.");
      }
      const category = fields.category.trim();
      if (category.length < 1 || category.length > 50) {
        throw new BadRequestException("Invalid finance transaction data.");
      }
      parsed.category = category;
    }
    if (Object.hasOwn(fields, "transactionDate")) {
      parsed.transactionDate = this.parseDate(fields.transactionDate);
    }
    if (Object.hasOwn(fields, "description")) {
      if (fields.description !== null && typeof fields.description !== "string") {
        throw new BadRequestException("Invalid finance transaction data.");
      }
      const description =
        typeof fields.description === "string" ? fields.description.trim() : null;
      if (description !== null && description.length > 500) {
        throw new BadRequestException("Invalid finance transaction data.");
      }
      parsed.description = description || null;
    }

    return parsed;
  }

  private parseDate(value: unknown): Date {
    if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException("Invalid finance transaction data.");
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    if (
      Number.isNaN(date.valueOf()) ||
      date.toISOString().slice(0, 10) !== value
    ) {
      throw new BadRequestException("Invalid finance transaction data.");
    }
    return date;
  }

  private serialize<T extends { transactionDate: Date }>(record: T) {
    return {
      ...record,
      transactionDate: record.transactionDate.toISOString().slice(0, 10),
    };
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
