import assert from "node:assert/strict";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { PrismaService } from "../dist/prisma.service.js";

test("the API can query the migrated users table", async (context) => {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });
  context.after(() => app.close());

  const userCount = await app.get(PrismaService).client.user.count();
  assert.ok(Number.isInteger(userCount) && userCount >= 0);
});
