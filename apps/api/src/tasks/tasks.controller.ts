import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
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
  constructor(
    @Inject(TasksService) private readonly tasksService: TasksService,
  ) {}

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

  @Get(":taskId")
  @UseGuards(SessionGuard)
  read(
    @Param("workspaceId") workspaceId: string,
    @Param("projectId") projectId: string,
    @Param("taskId") taskId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tasksService.read(
      workspaceId,
      projectId,
      taskId,
      request.user.id,
    );
  }

  @Patch(":taskId")
  @UseGuards(SessionGuard, RequestOriginGuard)
  update(
    @Param("workspaceId") workspaceId: string,
    @Param("projectId") projectId: string,
    @Param("taskId") taskId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tasksService.update(
      workspaceId,
      projectId,
      taskId,
      input,
      request.user.id,
    );
  }

  @Delete(":taskId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard, RequestOriginGuard)
  delete(
    @Param("workspaceId") workspaceId: string,
    @Param("projectId") projectId: string,
    @Param("taskId") taskId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tasksService.delete(
      workspaceId,
      projectId,
      taskId,
      request.user.id,
    );
  }
}
