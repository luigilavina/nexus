import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { DatabaseModule } from "../database/database.module";
import { AssistantController } from "./assistant.controller";
import { AssistantProvider } from "./assistant.provider";
import { AssistantService } from "./assistant.service";
import { MockAssistantProvider } from "./mock-assistant.provider";

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    { provide: AssistantProvider, useClass: MockAssistantProvider },
  ],
})
export class AssistantModule {}
