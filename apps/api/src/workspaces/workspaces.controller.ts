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

  @Get(":id")
  @UseGuards(SessionGuard)
  getById(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.workspaceService.getById(id, request.user.id);
  }
}
