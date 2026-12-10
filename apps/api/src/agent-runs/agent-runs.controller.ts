import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { SessionGuard } from "../auth/session.guard";
import { RequestOriginGuard } from "../auth/session-security";
import { AgentRunsService } from "./agent-runs.service";

interface AuthenticatedRequest {
  user: { id: string; email: string };
}

@Controller("workspaces/:workspaceId/agent-runs")
export class AgentRunsController {
  constructor(
    @Inject(AgentRunsService)
    private readonly agentRunsService: AgentRunsService,
  ) {}

  @Post()
  @UseGuards(SessionGuard, RequestOriginGuard)
  create(
    @Param("workspaceId") workspaceId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agentRunsService.create(workspaceId, input, request.user.id);
  }

  @Get(":runId")
  @UseGuards(SessionGuard)
  getById(
    @Param("workspaceId") workspaceId: string,
    @Param("runId") runId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agentRunsService.getById(workspaceId, runId, request.user.id);
  }

  @Post(":runId/approve")
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard, RequestOriginGuard)
  approve(
    @Param("workspaceId") workspaceId: string,
    @Param("runId") runId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agentRunsService.decide(
      workspaceId,
      runId,
      input,
      request.user.id,
      "APPROVE",
    );
  }

  @Post(":runId/reject")
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard, RequestOriginGuard)
  reject(
    @Param("workspaceId") workspaceId: string,
    @Param("runId") runId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agentRunsService.decide(
      workspaceId,
      runId,
      input,
      request.user.id,
      "REJECT",
    );
  }
}
