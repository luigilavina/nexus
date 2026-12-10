import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { SessionGuard } from "../auth/session.guard";
import { RequestOriginGuard } from "../auth/session-security";
import { WorkspaceTableColumnsService } from "./workspace-table-columns.service";

interface AuthenticatedRequest {
  user: { id: string; email: string };
}

@Controller("workspaces/:workspaceId/tables/:tableId/columns")
export class WorkspaceTableColumnsController {
  constructor(
    @Inject(WorkspaceTableColumnsService)
    private readonly columnsService: WorkspaceTableColumnsService,
  ) {}

  @Post()
  @UseGuards(SessionGuard, RequestOriginGuard)
  create(
    @Param("workspaceId") workspaceId: string,
    @Param("tableId") tableId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.columnsService.create(
      workspaceId,
      tableId,
      input,
      request.user.id,
    );
  }

  @Patch(":columnId")
  @UseGuards(SessionGuard, RequestOriginGuard)
  updateFormula(
    @Param("workspaceId") workspaceId: string,
    @Param("tableId") tableId: string,
    @Param("columnId") columnId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.columnsService.updateFormula(
      workspaceId,
      tableId,
      columnId,
      input,
      request.user.id,
    );
  }

  @Get()
  @UseGuards(SessionGuard)
  list(
    @Param("workspaceId") workspaceId: string,
    @Param("tableId") tableId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.columnsService.list(workspaceId, tableId, request.user.id);
  }
}
