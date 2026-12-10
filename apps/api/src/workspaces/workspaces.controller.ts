import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { SessionGuard } from "../auth/session.guard";
import { RequestOriginGuard } from "../auth/session-security";
import { WorkspaceService } from "./workspace.service";

interface AuthenticatedRequest {
  user: { id: string; email: string };
}

@Controller("workspaces")
export class WorkspacesController {
  constructor(
    @Inject(WorkspaceService)
    private readonly workspaceService: WorkspaceService,
  ) {}

  @Post()
  @UseGuards(SessionGuard, RequestOriginGuard)
  create(@Body() input: unknown, @Req() request: AuthenticatedRequest) {
    return this.workspaceService.create(input, request.user.id);
  }

  @Get()
  @UseGuards(SessionGuard)
  list(@Req() request: AuthenticatedRequest) {
    return this.workspaceService.list(request.user.id);
  }

  @Get(":id/analytics/tasks")
  @UseGuards(SessionGuard)
  taskAnalytics(
    @Param("id") id: string,
    @Query("projectId") projectId: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workspaceService.taskAnalytics(id, request.user.id, projectId);
  }

  @Get(":id/analytics/tasks/activity")
  @UseGuards(SessionGuard)
  taskActivity(
    @Param("id") id: string,
    @Query("projectId") projectId: string | undefined,
    @Query("months") months: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.workspaceService.taskActivity(
      id,
      request.user.id,
      projectId,
      months,
    );
  }

  @Get(":id")
  @UseGuards(SessionGuard)
  getById(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.workspaceService.getById(id, request.user.id);
  }
}
