import {
  Body,
  Controller,
  Delete,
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
import { WorkspaceTablesService } from "./workspace-tables.service";

interface AuthenticatedRequest {
  user: { id: string; email: string };
}

@Controller("workspaces/:workspaceId/tables")
export class WorkspaceTablesController {
  constructor(
    @Inject(WorkspaceTablesService)
    private readonly tablesService: WorkspaceTablesService,
  ) {}

  @Post()
  @UseGuards(SessionGuard, RequestOriginGuard)
  create(
    @Param("workspaceId") workspaceId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tablesService.create(workspaceId, input, request.user.id);
  }

  @Get()
  @UseGuards(SessionGuard)
  list(
    @Param("workspaceId") workspaceId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.tablesService.list(workspaceId, request.user.id);
  }

  @Delete(":tableId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard, RequestOriginGuard)
  delete(
    @Param("workspaceId") workspaceId: string,
    @Param("tableId") tableId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    return this.tablesService.delete(workspaceId, tableId, request.user.id);
  }
}
