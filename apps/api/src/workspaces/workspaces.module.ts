import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { DatabaseModule } from "../database/database.module";
import { WorkspaceService } from "./workspace.service";
import { WorkspaceEventsController } from "./workspace-events.controller";
import { WorkspaceEventsService } from "./workspace-events.service";
import { WorkspacesController } from "./workspaces.controller";

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [WorkspacesController, WorkspaceEventsController],
  providers: [WorkspaceService, WorkspaceEventsService],
})
export class WorkspacesModule {}
