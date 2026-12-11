import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { configureCors } from "./cors.config";
import { configureHttpSecurity } from "./http-security.config";

async function bootstrap() {
  const envFile = resolve(__dirname, "../../../.env");
  if (existsSync(envFile)) {
    loadEnvFile(envFile);
  }

  const app = await NestFactory.create(AppModule);
  configureHttpSecurity(app);
  configureCors(app);
  await app.listen(3001, "127.0.0.1");
}

void bootstrap();
