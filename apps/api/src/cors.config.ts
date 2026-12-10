import type { INestApplication } from "@nestjs/common";
import { getAllowedWebOrigin } from "./auth/session-security";

export function configureCors(app: Pick<INestApplication, "enableCors">): void {
  app.enableCors({ origin: getAllowedWebOrigin(), credentials: true });
}
