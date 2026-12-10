import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PrismaService } from "../prisma.service";
import { AssistantProvider } from "./assistant.provider";
import type { AssistantTaskFact } from "./assistant.types";
import { validateAssistantResponse } from "./assistant-response";

const MAX_ASSISTANT_TASKS = 100;
const WORKSPACE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isEmptyRequest(value: unknown): boolean {
  return (
    value === undefined ||
    (typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      Object.keys(value).length === 0)
  );
}

@Injectable()
export class AssistantService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AssistantProvider)
    private readonly assistantProvider: AssistantProvider,
  ) {}

  async summarize(workspaceId: string, userId: string, request: unknown) {
    if (!isEmptyRequest(request)) {
      throw new BadRequestException("Invalid assistant request.");
    }
    if (!WORKSPACE_ID_PATTERN.test(workspaceId)) {
      throw new NotFoundException("Workspace not found.");
    }

    const workspace = await this.prisma.client.workspace.findFirst({
      where: { id: workspaceId, memberships: { some: { userId } } },
      select: { id: true },
    });
    if (!workspace) {
      throw new NotFoundException("Workspace not found.");
    }

    const rows = await this.prisma.client.task.findMany({
      where: {
        project: {
          is: {
            workspaceId,
            workspace: { is: { memberships: { some: { userId } } } },
          },
        },
      },
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        dueDate: true,
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: MAX_ASSISTANT_TASKS,
    });

    const taskFacts: AssistantTaskFact[] = rows
      .slice(0, MAX_ASSISTANT_TASKS)
      .map((task) => ({
        taskId: task.id,
        title: task.title.trim().slice(0, 200),
        status: task.status,
        priority: task.priority,
        dueDate: task.dueDate?.toISOString().slice(0, 10) ?? null,
      }));

    try {
      const response = await this.assistantProvider.summarize(taskFacts);
      return validateAssistantResponse(response, taskFacts);
    } catch {
      throw new ServiceUnavailableException(
        "Assistant summary is temporarily unavailable.",
      );
    }
  }
}
