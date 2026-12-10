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
import { WorkspaceTableRowsService } from "./workspace-table-rows.service";

interface AuthenticatedRequest {
  user: { id: string; email: string };
}

@Controller("workspaces/:workspaceId/tables/:tableId/rows")
export class WorkspaceTableRowsController {
  constructor(
    @Inject(WorkspaceTableRowsService)
    private readonly rowsService: WorkspaceTableRowsService,
  ) {}

  @Post()
  @UseGuards(SessionGuard, RequestOriginGuard)
  create(
    @Param("workspaceId") workspaceId: string,
    @Param("tableId") tableId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.rowsService.create(
      workspaceId,
      tableId,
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
    return this.rowsService.list(workspaceId, tableId, request.user.id);
  }
}
