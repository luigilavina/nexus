import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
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

  @Post("bulk")
  @UseGuards(SessionGuard, RequestOriginGuard)
  createBulk(
    @Param("workspaceId") workspaceId: string,
    @Param("tableId") tableId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.rowsService.createBulk(
      workspaceId,
      tableId,
      input,
      request.user.id,
    );
  }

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

  @Patch(":rowId")
  @UseGuards(SessionGuard, RequestOriginGuard)
  update(
    @Param("workspaceId") workspaceId: string,
    @Param("tableId") tableId: string,
    @Param("rowId") rowId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.rowsService.update(
      workspaceId,
      tableId,
      rowId,
      input,
      request.user.id,
    );
  }

  @Delete(":rowId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard, RequestOriginGuard)
  delete(
    @Param("workspaceId") workspaceId: string,
    @Param("tableId") tableId: string,
    @Param("rowId") rowId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.rowsService.delete(
      workspaceId,
      tableId,
      rowId,
      request.user.id,
    );
  }
}
