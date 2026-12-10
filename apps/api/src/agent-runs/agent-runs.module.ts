import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { DatabaseModule } from "../database/database.module";
import { AgentRunsController } from "./agent-runs.controller";
import { AgentRunsService } from "./agent-runs.service";

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [AgentRunsController],
  providers: [AgentRunsService],
})
export class AgentRunsModule {}
