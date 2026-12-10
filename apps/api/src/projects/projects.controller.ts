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
import { ProjectsService } from "./projects.service";

interface AuthenticatedRequest {
  user: { id: string; email: string };
}

@Controller("workspaces/:workspaceId/projects")
export class ProjectsController {
  constructor(
    @Inject(ProjectsService) private readonly projectsService: ProjectsService,
  ) {}

  @Post()
  @UseGuards(SessionGuard, RequestOriginGuard)
  create(
    @Param("workspaceId") workspaceId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.projectsService.create(workspaceId, input, request.user.id);
  }

  @Get()
  @UseGuards(SessionGuard)
  list(
    @Param("workspaceId") workspaceId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.projectsService.list(workspaceId, request.user.id);
  }

  @Get(":projectId")
  @UseGuards(SessionGuard)
  getById(
    @Param("workspaceId") workspaceId: string,
    @Param("projectId") projectId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.projectsService.getById(
      workspaceId,
      projectId,
      request.user.id,
    );
  }

  @Patch(":projectId")
  @UseGuards(SessionGuard, RequestOriginGuard)
  update(
    @Param("workspaceId") workspaceId: string,
    @Param("projectId") projectId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.projectsService.update(
      workspaceId,
      projectId,
      input,
      request.user.id,
    );
  }

  @Delete(":projectId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard, RequestOriginGuard)
  delete(
    @Param("workspaceId") workspaceId: string,
    @Param("projectId") projectId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    return this.projectsService.delete(
      workspaceId,
      projectId,
      request.user.id,
    );
  }
}
