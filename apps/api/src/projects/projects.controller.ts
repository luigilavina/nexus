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
}
