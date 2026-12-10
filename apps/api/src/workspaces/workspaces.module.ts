import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { DatabaseModule } from "../database/database.module";
import { WorkspaceService } from "./workspace.service";
import { WorkspaceEventsController } from "./workspace-events.controller";
import { WorkspaceEventsService } from "./workspace-events.service";
import { WorkspaceTableColumnsController } from "./workspace-table-columns.controller";
import { WorkspaceTableColumnsService } from "./workspace-table-columns.service";
import { WorkspaceTableRowsController } from "./workspace-table-rows.controller";
import { WorkspaceTableRowsService } from "./workspace-table-rows.service";
import { WorkspaceTablesController } from "./workspace-tables.controller";
import { WorkspaceTablesService } from "./workspace-tables.service";
import { WorkspacesController } from "./workspaces.controller";

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [
    WorkspacesController,
    WorkspaceEventsController,
    WorkspaceTablesController,
    WorkspaceTableColumnsController,
    WorkspaceTableRowsController,
  ],
  providers: [
    WorkspaceService,
    WorkspaceEventsService,
    WorkspaceTablesService,
    WorkspaceTableColumnsService,
    WorkspaceTableRowsService,
  ],
})
export class WorkspacesModule {}
