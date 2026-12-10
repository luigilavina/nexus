import assert from "node:assert/strict";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";

test("health is public and assistant summaries require a session", async (context) => {
  const app = await NestFactory.create(AppModule, { logger: false });
  context.after(() => app.close());

  await app.listen(0, "127.0.0.1");
  const response = await fetch(`${await app.getUrl()}/health`, {
    signal: AbortSignal.timeout(5_000),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });

  const assistantResponse = await fetch(
    `${await app.getUrl()}/workspaces/00000000-0000-4000-8000-000000000001/assistant/summary`,
    { method: "POST", signal: AbortSignal.timeout(5_000) },
  );
  assert.equal(assistantResponse.status, 401);
});
