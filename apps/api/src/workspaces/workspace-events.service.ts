import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma.service";

interface CalendarEventInput {
  title: string;
  eventDate: Date;
}

@Injectable()
export class WorkspaceEventsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async create(workspaceId: string, input: unknown, userId: string) {
    const eventInput = this.parseInput(input);
    this.assertUuid(workspaceId);

    const event = await this.prisma.client.$transaction(async (transaction) => {
      await this.requireMembership(transaction, workspaceId, userId);
      return transaction.calendarEvent.create({
        data: {
          workspaceId,
          title: eventInput.title,
          eventDate: eventInput.eventDate,
        },
        select: {
          id: true,
          workspaceId: true,
          title: true,
          eventDate: true,
          createdAt: true,
        },
      });
    });

    return this.serialize(event);
  }

  async list(workspaceId: string, userId: string) {
    this.assertUuid(workspaceId);

    const events = await this.prisma.client.$transaction(
      async (transaction) => {
        await this.requireMembership(transaction, workspaceId, userId);
        return transaction.calendarEvent.findMany({
          where: { workspaceId },
          select: {
            id: true,
            workspaceId: true,
            title: true,
            eventDate: true,
            createdAt: true,
          },
          orderBy: [{ eventDate: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        });
      },
    );

    return events.map((event) => this.serialize(event));
  }

  async delete(workspaceId: string, eventId: string, userId: string) {
    this.assertUuid(workspaceId);
    this.assertUuid(eventId, "Event");

    const deleted = await this.prisma.client.calendarEvent.deleteMany({
      where: {
        id: eventId,
        workspaceId,
        workspace: { is: { memberships: { some: { userId } } } },
      },
    });
    if (deleted.count !== 1) throw new NotFoundException("Event not found.");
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

  private parseInput(input: unknown): CalendarEventInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid calendar event data.");
    }

    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).some(
        (field) => field !== "title" && field !== "eventDate",
      ) ||
      typeof fields.title !== "string"
    ) {
      throw new BadRequestException("Invalid calendar event data.");
    }

    const title = fields.title.trim();
    if (title.length < 1 || title.length > 100) {
      throw new BadRequestException("Invalid calendar event data.");
    }

    return { title, eventDate: this.parseEventDate(fields.eventDate) };
  }

  private parseEventDate(value: unknown): Date {
    if (
      typeof value !== "string" ||
      !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
      throw new BadRequestException("Invalid calendar event data.");
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    if (
      Number.isNaN(date.valueOf()) ||
      date.toISOString().slice(0, 10) !== value
    ) {
      throw new BadRequestException("Invalid calendar event data.");
    }

    return date;
  }

  private serialize<T extends { eventDate: Date }>(event: T) {
    return {
      ...event,
      eventDate: event.eventDate.toISOString().slice(0, 10),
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
