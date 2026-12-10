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
import { SessionGuard } from "../auth/session.guard";
import { RequestOriginGuard } from "../auth/session-security";
import { WorkspaceEventsService } from "./workspace-events.service";

interface AuthenticatedRequest {
  user: { id: string; email: string };
}

@Controller("workspaces/:workspaceId/events")
export class WorkspaceEventsController {
  constructor(
    @Inject(WorkspaceEventsService)
    private readonly eventsService: WorkspaceEventsService,
  ) {}

  @Post()
  @UseGuards(SessionGuard, RequestOriginGuard)
  create(
    @Param("workspaceId") workspaceId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.eventsService.create(workspaceId, input, request.user.id);
  }

  @Get()
  @UseGuards(SessionGuard)
  list(
    @Param("workspaceId") workspaceId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.eventsService.list(workspaceId, request.user.id);
  }
}
