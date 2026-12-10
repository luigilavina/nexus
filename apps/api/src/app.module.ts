import { Module } from "@nestjs/common";
import { AgentRunsModule } from "./agent-runs/agent-runs.module";
import { AssistantModule } from "./assistant/assistant.module";
import { AuthModule } from "./auth/auth.module";
import { DatabaseModule } from "./database/database.module";
import { HealthController } from "./health.controller";
import { ProjectsModule } from "./projects/projects.module";
import { TasksModule } from "./tasks/tasks.module";
import { WorkspacesModule } from "./workspaces/workspaces.module";

@Module({
  imports: [
    AuthModule,
    DatabaseModule,
    WorkspacesModule,
    ProjectsModule,
    TasksModule,
    AssistantModule,
    AgentRunsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
