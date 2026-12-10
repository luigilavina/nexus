import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { RequestOriginGuard } from "../auth/session-security";
import { SessionGuard } from "../auth/session.guard";
import { TasksService } from "./tasks.service";

interface AuthenticatedRequest {
  user: { id: string; email: string };
}

@Controller("workspaces/:workspaceId/projects/:projectId/tasks")
export class TasksController {
  constructor(@Inject(TasksService) private readonly tasksService: TasksService) {}

  @Post()
  @UseGuards(SessionGuard, RequestOriginGuard)
  create(
    @Param("workspaceId") workspaceId: string,
    @Param("projectId") projectId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tasksService.create(
      workspaceId,
      projectId,
      input,
      request.user.id,
    );
  }

  @Get()
  @UseGuards(SessionGuard)
  list(
    @Param("workspaceId") workspaceId: string,
    @Param("projectId") projectId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tasksService.list(workspaceId, projectId, request.user.id);
  }
}
