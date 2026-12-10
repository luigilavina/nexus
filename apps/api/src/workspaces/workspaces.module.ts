import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { DatabaseModule } from "../database/database.module";
import { WorkspaceService } from "./workspace.service";
import { WorkspaceEventsController } from "./workspace-events.controller";
import { WorkspaceEventsService } from "./workspace-events.service";
import { WorkspaceTableColumnsController } from "./workspace-table-columns.controller";
import { WorkspaceTableColumnsService } from "./workspace-table-columns.service";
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
  ],
  providers: [
    WorkspaceService,
    WorkspaceEventsService,
    WorkspaceTablesService,
    WorkspaceTableColumnsService,
  ],
})
export class WorkspacesModule {}
