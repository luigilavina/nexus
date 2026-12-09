import assert from "node:assert/strict";
import { argon2, randomUUID, timingSafeEqual } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { PrismaService } from "../dist/prisma.service.js";

function deriveArgon2id(password, salt) {
  return new Promise((resolve, reject) => {
    argon2(
      "argon2id",
      {
        message: Buffer.from(password, "utf8"),
        nonce: salt,
        parallelism: 1,
        tagLength: 32,
        memory: 19_456,
        passes: 2,
      },
      (error, derivedKey) => (error ? reject(error) : resolve(derivedKey)),
    );
  });
}

test("registration validates input, stores an Argon2id hash, and limits attempts", async (context) => {
  const app = await NestFactory.create(AppModule, {
    logger: false,
  });
  context.after(() => app.close());

  await app.listen(0, "127.0.0.1");
  const prisma = app.get(PrismaService).client;
  const baseUrl = await app.getUrl();
  const email = `NEX009-${randomUUID()}@Example.com`;
  const normalizedEmail = email.toLowerCase();
  const shortPasswordEmail = `short-${randomUUID()}@example.com`;
  const extraFieldEmail = `extra-${randomUUID()}@example.com`;
  const password = "A fictional passphrase for integration tests";
  const request = (body) =>
    fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
    });

  const success = await request({ email, password });
  assert.equal(success.status, 201);
  const responseUser = await success.json();
  assert.deepEqual(Object.keys(responseUser).sort(), [
    "createdAt",
    "email",
    "id",
  ]);
  assert.equal(responseUser.email, normalizedEmail);

  const storedUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  assert.ok(storedUser);
  assert.equal(
    storedUser.passwordHash.startsWith("$argon2id$v=19$m=19456,t=2,p=1$"),
    true,
  );
  assert.notEqual(storedUser.passwordHash, password);

  const [, algorithm, version, parameters, salt, encodedHash] =
    storedUser.passwordHash.split("$");
  assert.equal(algorithm, "argon2id");
  assert.equal(version, "v=19");
  assert.equal(parameters, "m=19456,t=2,p=1");
  const derivedKey = await deriveArgon2id(
    password,
    Buffer.from(salt, "base64"),
  );
  assert.equal(
    timingSafeEqual(derivedKey, Buffer.from(encodedHash, "base64")),
    true,
  );

  const malformedEmail = await request({ email: "invalid", password });
  assert.equal(malformedEmail.status, 400);

  const shortPassword = await request({
    email: shortPasswordEmail,
    password: "short",
  });
  assert.equal(shortPassword.status, 400);
  assert.equal(
    await prisma.user.findUnique({ where: { email: shortPasswordEmail } }),
    null,
  );

  const duplicate = await request({
    email,
    password: "Another fictional passphrase",
  });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), {
    statusCode: 409,
    message: "An account with this email already exists.",
    error: "Conflict",
  });

  const extraField = await request({
    email: extraFieldEmail,
    password,
    role: "admin",
  });
  assert.equal(extraField.status, 400);
  assert.equal(
    await prisma.user.findUnique({ where: { email: extraFieldEmail } }),
    null,
  );

  const rateLimited = await request({
    email: `limited-${randomUUID()}@example.com`,
    password,
  });
  assert.equal(rateLimited.status, 429);
});
