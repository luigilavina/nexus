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
import { WorkspaceFinanceService } from "./workspace-finance.service";

interface AuthenticatedRequest {
  user: { id: string; email: string };
}

@Controller("workspaces/:workspaceId/finance/transactions")
export class WorkspaceFinanceController {
  constructor(
    @Inject(WorkspaceFinanceService)
    private readonly financeService: WorkspaceFinanceService,
  ) {}

  @Post()
  @UseGuards(SessionGuard, RequestOriginGuard)
  create(
    @Param("workspaceId") workspaceId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.financeService.create(workspaceId, input, request.user.id);
  }

  @Get()
  @UseGuards(SessionGuard)
  list(
    @Param("workspaceId") workspaceId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.financeService.list(workspaceId, request.user.id);
  }

  @Post("installments")
  @UseGuards(SessionGuard, RequestOriginGuard)
  createInstallments(
    @Param("workspaceId") workspaceId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.financeService.createInstallments(
      workspaceId,
      input,
      request.user.id,
    );
  }

  @Patch(":transactionId")
  @UseGuards(SessionGuard, RequestOriginGuard)
  update(
    @Param("workspaceId") workspaceId: string,
    @Param("transactionId") transactionId: string,
    @Body() input: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.financeService.update(
      workspaceId,
      transactionId,
      input,
      request.user.id,
    );
  }

  @Delete(":transactionId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard, RequestOriginGuard)
  delete(
    @Param("workspaceId") workspaceId: string,
    @Param("transactionId") transactionId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    return this.financeService.delete(
      workspaceId,
      transactionId,
      request.user.id,
    );
  }
}
