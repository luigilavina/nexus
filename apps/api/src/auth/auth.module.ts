import { Module } from "@nestjs/common";
import { ThrottlerModule } from "@nestjs/throttler";
import { DatabaseModule } from "../database/database.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { RequestOriginGuard } from "./session-security";
import { SessionGuard } from "./session.guard";

@Module({
  imports: [
    DatabaseModule,
    ThrottlerModule.forRoot([{ limit: 5, ttl: 60_000 }]),
  ],
  controllers: [AuthController],
  providers: [AuthService, RequestOriginGuard, SessionGuard],
  exports: [AuthService, RequestOriginGuard, SessionGuard],
})
export class AuthModule {}
