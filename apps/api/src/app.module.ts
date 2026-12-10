import { Module } from "@nestjs/common";
import { AuthModule } from "./auth/auth.module";
import { DatabaseModule } from "./database/database.module";
import { HealthController } from "./health.controller";
import { WorkspacesModule } from "./workspaces/workspaces.module";
import { ProjectsModule } from "./projects/projects.module";

@Module({
  imports: [AuthModule, DatabaseModule, WorkspacesModule, ProjectsModule],
  controllers: [HealthController],
})
export class AppModule {}
