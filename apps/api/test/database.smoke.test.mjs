import assert from "node:assert/strict";
import { argon2, createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { getSessionCookieName } from "../dist/auth/session-security.js";
import { configureCors } from "../dist/cors.config.js";
import { configureHttpSecurity } from "../dist/http-security.config.js";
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

test("registration, authentication, and private workspace authorization are enforced", async (context) => {
  const app = await NestFactory.create(AppModule, {
    logger: false,
  });
  configureHttpSecurity(app);
  configureCors(app);
  context.after(() => app.close());

  await app.listen(0, "127.0.0.1");
  const prisma = app.get(PrismaService).client;
  const baseUrl = await app.getUrl();
  const email = `NEX009-${randomUUID()}@Example.com`;
  const normalizedEmail = email.toLowerCase();
  const shortPasswordEmail = `short-${randomUUID()}@example.com`;
  const extraFieldEmail = `extra-${randomUUID()}@example.com`;
  const password = "A fictional passphrase for integration tests";
  const cookieName = getSessionCookieName();
  const request = (path, options = {}) => {
    const headers = {};
    if (options.body !== undefined) {
      headers["content-type"] = "application/json";
    }
    if (options.origin) {
      headers.origin = options.origin;
    }
    if (options.cookie) {
      headers.cookie = options.cookie;
    }

    return fetch(`${baseUrl}${path}`, {
      method: options.method ?? "POST",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(5_000),
    });
  };
  const register = (body) => request("/auth/register", { body });
  const sessionRequest = (cookie) =>
    request("/auth/session", { method: "GET", cookie });
  const multipartRequest = (
    path,
    { method = "PUT", cookie, origin, bytes, mediaType, filename = "photo.png" },
  ) => {
    const form = new FormData();
    form.append("photo", new Blob([bytes], { type: mediaType }), filename);
    const headers = {};
    if (origin) headers.origin = origin;
    if (cookie) headers.cookie = cookie;

    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
  };

  const preflight = await fetch(`${baseUrl}/auth/login`, {
    method: "OPTIONS",
    headers: {
      origin: "http://localhost:3000",
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type",
    },
    signal: AbortSignal.timeout(5_000),
  });
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("access-control-allow-origin"),
    "http://localhost:3000",
  );
  assert.equal(
    preflight.headers.get("access-control-allow-credentials"),
    "true",
  );

  const success = await register({ email, password });
  assert.equal(success.status, 201);
  const responseUser = await success.json();
  assert.deepEqual(Object.keys(responseUser).sort(), [
    "createdAt",
    "displayName",
    "email",
    "id",
  ]);
  assert.equal(responseUser.email, normalizedEmail);
  assert.equal(responseUser.displayName, null);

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

  const malformedEmail = await register({ email: "invalid", password });
  assert.equal(malformedEmail.status, 400);

  const shortPassword = await register({
    email: shortPasswordEmail,
    password: "short",
  });
  assert.equal(shortPassword.status, 400);
  assert.equal(
    await prisma.user.findUnique({ where: { email: shortPasswordEmail } }),
    null,
  );

  const duplicate = await register({
    email,
    password: "Another fictional passphrase",
  });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), {
    statusCode: 409,
    message: "An account with this email already exists.",
    error: "Conflict",
  });

  const extraField = await register({
    email: extraFieldEmail,
    password,
    role: "admin",
  });
  assert.equal(extraField.status, 400);
  assert.equal(
    await prisma.user.findUnique({ where: { email: extraFieldEmail } }),
    null,
  );

  const rateLimited = await register({
    email: `limited-${randomUUID()}@example.com`,
    password,
  });
  assert.equal(rateLimited.status, 429);

  const noSession = await sessionRequest(undefined);
  assert.equal(noSession.status, 401);

  const rejectedOrigin = await request("/auth/login", {
    body: { email, password },
    origin: "https://attacker.example",
  });
  assert.equal(rejectedOrigin.status, 403);

  const rejectedMissingOrigin = await request("/auth/login", {
    body: { email, password },
  });
  assert.equal(rejectedMissingOrigin.status, 403);

  const invalidCredentials = await request("/auth/login", {
    body: { email, password: "A different fictional passphrase" },
    origin: "http://localhost:3000",
  });
  assert.equal(invalidCredentials.status, 401);

  const unknownAccount = await request("/auth/login", {
    body: { email: `unknown-${randomUUID()}@example.com`, password },
    origin: "http://localhost:3000",
  });
  assert.equal(unknownAccount.status, 401);
  assert.deepEqual(
    await unknownAccount.json(),
    await invalidCredentials.clone().json(),
  );

  const login = await request("/auth/login", {
    body: { email, password },
    origin: "http://localhost:3000",
  });
  assert.equal(login.status, 201);
  const loginResponse = await login.json();
  assert.deepEqual(Object.keys(loginResponse).sort(), ["expiresAt", "user"]);
  assert.deepEqual(loginResponse.user, {
    id: responseUser.id,
    email: normalizedEmail,
    displayName: null,
  });
  const setCookie = login.headers.get("set-cookie");
  assert.ok(setCookie?.startsWith(`${cookieName}=`));
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  assert.match(setCookie, /Path=\//i);

  const sessionToken = setCookie.split(";")[0].slice(cookieName.length + 1);
  const sessionCookie = `${cookieName}=${sessionToken}`;
  const tokenHash = createHash("sha256")
    .update(sessionToken, "utf8")
    .digest("hex");
  const storedSession = await prisma.session.findUnique({
    where: { tokenHash },
  });
  assert.ok(storedSession);
  assert.notEqual(storedSession.tokenHash, sessionToken);

  const activeSession = await sessionRequest(sessionCookie);
  assert.equal(activeSession.status, 200);
  assert.equal(activeSession.headers.get("cache-control"), "no-store");
  assert.equal(
    activeSession.headers.get("access-control-allow-origin"),
    "http://localhost:3000",
  );
  assert.equal(
    activeSession.headers.get("access-control-allow-credentials"),
    "true",
  );
  assert.deepEqual(await activeSession.json(), {
    id: responseUser.id,
    email: normalizedEmail,
    displayName: null,
  });

  const unauthenticatedProfileUpdate = await request("/auth/profile", {
    method: "PATCH",
    body: { displayName: "Ignored" },
    origin: "http://localhost:3000",
  });
  assert.equal(unauthenticatedProfileUpdate.status, 401);

  const rejectedProfileOrigin = await request("/auth/profile", {
    method: "PATCH",
    body: { displayName: "Ignored" },
    cookie: sessionCookie,
    origin: "https://attacker.example",
  });
  assert.equal(rejectedProfileOrigin.status, 403);

  const invalidProfilePayload = await request("/auth/profile", {
    method: "PATCH",
    body: { displayName: "Injected", userId: randomUUID() },
    cookie: sessionCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidProfilePayload.status, 400);

  for (const displayName of ["   ", "x".repeat(81), "invalid\nname", 42]) {
    const invalidProfileName = await request("/auth/profile", {
      method: "PATCH",
      body: { displayName },
      cookie: sessionCookie,
      origin: "http://localhost:3000",
    });
    assert.equal(invalidProfileName.status, 400);
  }
  assert.equal(
    (
      await prisma.user.findUnique({
        where: { id: responseUser.id },
        select: { displayName: true },
      })
    ).displayName,
    null,
  );

  const profileUpdate = await request("/auth/profile", {
    method: "PATCH",
    body: { displayName: "  Ada Lovelace  " },
    cookie: sessionCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(profileUpdate.status, 200);
  assert.equal(profileUpdate.headers.get("cache-control"), "no-store");
  assert.deepEqual(await profileUpdate.json(), {
    id: responseUser.id,
    email: normalizedEmail,
    displayName: "Ada Lovelace",
  });

  const updatedSession = await sessionRequest(sessionCookie);
  assert.deepEqual(await updatedSession.json(), {
    id: responseUser.id,
    email: normalizedEmail,
    displayName: "Ada Lovelace",
  });

  const profilePhotoPath = "/auth/profile/photo";
  const pngPhoto = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
    "base64",
  );
  assert.equal(
    (await request(profilePhotoPath, { method: "GET" })).status,
    401,
  );
  assert.equal(
    (await request(profilePhotoPath, { method: "GET", cookie: sessionCookie }))
      .status,
    404,
  );
  assert.equal(
    (
      await multipartRequest(profilePhotoPath, {
        bytes: pngPhoto,
        mediaType: "image/png",
        origin: "http://localhost:3000",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await multipartRequest(profilePhotoPath, {
        bytes: pngPhoto,
        mediaType: "image/png",
        cookie: sessionCookie,
        origin: "https://attacker.example",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await multipartRequest(profilePhotoPath, {
        bytes: Buffer.from("not an image"),
        mediaType: "image/png",
        cookie: sessionCookie,
        origin: "http://localhost:3000",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await multipartRequest(profilePhotoPath, {
        bytes: Buffer.from("<svg></svg>"),
        mediaType: "image/svg+xml",
        cookie: sessionCookie,
        origin: "http://localhost:3000",
        filename: "photo.svg",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await multipartRequest(profilePhotoPath, {
        bytes: Buffer.concat([pngPhoto, Buffer.alloc(2 * 1024 * 1024)]),
        mediaType: "image/png",
        cookie: sessionCookie,
        origin: "http://localhost:3000",
      })
    ).status,
    413,
  );

  const uploadedPhoto = await multipartRequest(profilePhotoPath, {
    bytes: pngPhoto,
    mediaType: "image/png",
    cookie: sessionCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(uploadedPhoto.status, 204);
  const savedPhotoRecord = await prisma.profilePhoto.findUnique({
    where: { userId: responseUser.id },
  });
  assert.equal(savedPhotoRecord.mediaType, "image/png");
  assert.deepEqual(Buffer.from(savedPhotoRecord.imageData), pngPhoto);

  const jpegPhoto = Buffer.from([0xff, 0xd8, 0xff, 0x01, 0x02]);
  const replacedPhoto = await multipartRequest(profilePhotoPath, {
    bytes: jpegPhoto,
    mediaType: "image/jpeg",
    cookie: sessionCookie,
    origin: "http://localhost:3000",
    filename: "replacement.jpg",
  });
  assert.equal(replacedPhoto.status, 204);
  const replacedPhotoRecord = await prisma.profilePhoto.findUnique({
    where: { userId: responseUser.id },
  });
  assert.equal(replacedPhotoRecord.mediaType, "image/jpeg");
  assert.deepEqual(Buffer.from(replacedPhotoRecord.imageData), jpegPhoto);

  const retrievedPhoto = await request(profilePhotoPath, {
    method: "GET",
    cookie: sessionCookie,
  });
  assert.equal(retrievedPhoto.status, 200);
  assert.equal(retrievedPhoto.headers.get("content-type"), "image/jpeg");
  assert.equal(retrievedPhoto.headers.get("cache-control"), "private, no-store");
  assert.equal(retrievedPhoto.headers.get("pragma"), "no-cache");
  assert.equal(retrievedPhoto.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await retrievedPhoto.arrayBuffer()), jpegPhoto);

  const sessionWithPhoto = await sessionRequest(sessionCookie);
  assert.deepEqual(await sessionWithPhoto.json(), {
    id: responseUser.id,
    email: normalizedEmail,
    displayName: "Ada Lovelace",
  });
  assert.equal(
    (
      await request(`${profilePhotoPath}/${randomUUID()}`, {
        method: "GET",
        cookie: sessionCookie,
      })
    ).status,
    404,
  );
  const loginWithPhoto = await request("/auth/login", {
    body: { email, password },
    origin: "http://localhost:3000",
  });
  assert.equal(loginWithPhoto.status, 201);
  assert.deepEqual((await loginWithPhoto.json()).user, {
    id: responseUser.id,
    email: normalizedEmail,
    displayName: "Ada Lovelace",
  });

  const rejectedPhotoDeleteOrigin = await request(profilePhotoPath, {
    method: "DELETE",
    cookie: sessionCookie,
    origin: "https://attacker.example",
  });
  assert.equal(rejectedPhotoDeleteOrigin.status, 403);
  const deletedPhoto = await request(profilePhotoPath, {
    method: "DELETE",
    cookie: sessionCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(deletedPhoto.status, 204);
  assert.equal(
    await prisma.profilePhoto.findUnique({
      where: { userId: responseUser.id },
    }),
    null,
  );
  assert.equal(
    (
      await request(profilePhotoPath, { method: "GET", cookie: sessionCookie })
    ).status,
    404,
  );

  const clearedProfile = await request("/auth/profile", {
    method: "PATCH",
    body: { displayName: null },
    cookie: sessionCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(clearedProfile.status, 200);
  assert.equal((await clearedProfile.json()).displayName, null);

  const restoredProfile = await request("/auth/profile", {
    method: "PATCH",
    body: { displayName: "Ada Lovelace" },
    cookie: sessionCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(restoredProfile.status, 200);

  const unauthenticatedWorkspace = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001",
    { method: "GET" },
  );
  assert.equal(unauthenticatedWorkspace.status, 401);

  const unauthenticatedWorkspaceList = await request("/workspaces", {
    method: "GET",
  });
  assert.equal(unauthenticatedWorkspaceList.status, 401);

  const unauthenticatedTaskAnalytics = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001/analytics/tasks",
    { method: "GET" },
  );
  assert.equal(unauthenticatedTaskAnalytics.status, 401);
  const unauthenticatedTaskActivity = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001/analytics/tasks/activity",
    { method: "GET" },
  );
  assert.equal(unauthenticatedTaskActivity.status, 401);
  const unauthenticatedTables = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001/tables",
    { method: "GET" },
  );
  assert.equal(unauthenticatedTables.status, 401);
  const unauthenticatedTableCreate = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001/tables",
    {
      body: { name: "Roadmap" },
      origin: "http://localhost:3000",
    },
  );
  assert.equal(unauthenticatedTableCreate.status, 401);
  const unauthenticatedColumns = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001/tables/00000000-0000-4000-8000-000000000002/columns",
    { method: "GET" },
  );
  assert.equal(unauthenticatedColumns.status, 401);
  const unauthenticatedColumnCreate = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001/tables/00000000-0000-4000-8000-000000000002/columns",
    {
      body: { name: "Title", type: "TEXT" },
      origin: "http://localhost:3000",
    },
  );
  assert.equal(unauthenticatedColumnCreate.status, 401);
  const unauthenticatedRows = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001/tables/00000000-0000-4000-8000-000000000002/rows",
    { method: "GET" },
  );
  assert.equal(unauthenticatedRows.status, 401);
  const unauthenticatedRowCreate = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001/tables/00000000-0000-4000-8000-000000000002/rows",
    { body: { values: {} }, origin: "http://localhost:3000" },
  );
  assert.equal(unauthenticatedRowCreate.status, 401);
  const unauthenticatedRowUpdate = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001/tables/00000000-0000-4000-8000-000000000002/rows/00000000-0000-4000-8000-000000000003",
    {
      method: "PATCH",
      body: { values: {} },
      origin: "http://localhost:3000",
    },
  );
  assert.equal(unauthenticatedRowUpdate.status, 401);
  const unauthenticatedRowDelete = await request(
    "/workspaces/00000000-0000-4000-8000-000000000001/tables/00000000-0000-4000-8000-000000000002/rows/00000000-0000-4000-8000-000000000003",
    { method: "DELETE", origin: "http://localhost:3000" },
  );
  assert.equal(unauthenticatedRowDelete.status, 401);

  const unauthenticatedCreate = await request("/workspaces", {
    method: "POST",
    body: { name: "Private integration workspace" },
    origin: "http://localhost:3000",
  });
  assert.equal(unauthenticatedCreate.status, 401);

  const ownerCookie = `${cookieName}=${sessionToken}`;
  const workspaceResponse = await request("/workspaces", {
    method: "POST",
    body: { name: "  Private integration workspace  " },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(workspaceResponse.status, 201);
  const workspace = await workspaceResponse.json();
  assert.equal(workspace.name, "Private integration workspace");
  assert.ok(workspace.id);

  const workspaceTablesPath = `/workspaces/${workspace.id}/tables`;
  const invalidTableName = await request(workspaceTablesPath, {
    body: { name: "   " },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidTableName.status, 400);
  const oversizedTableName = await request(workspaceTablesPath, {
    body: { name: "T".repeat(101) },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(oversizedTableName.status, 400);
  const extraTableField = await request(workspaceTablesPath, {
    body: { name: "Roadmap", columns: [] },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(extraTableField.status, 400);

  const createdTableResponse = await request(workspaceTablesPath, {
    body: { name: "  Roadmap  " },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(createdTableResponse.status, 201);
  const createdTable = await createdTableResponse.json();
  assert.equal(createdTable.name, "Roadmap");
  assert.equal(createdTable.workspaceId, workspace.id);
  assert.ok(createdTable.id);
  assert.ok(createdTable.createdAt);
  assert.equal(createdTable.createdAt, createdTable.updatedAt);

  const secondTableResponse = await request(workspaceTablesPath, {
    body: { name: "Goals" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(secondTableResponse.status, 201);
  const secondTable = await secondTableResponse.json();

  const listedTablesResponse = await request(workspaceTablesPath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(listedTablesResponse.status, 200);
  const expectedTableOrder = [createdTable, secondTable].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  );
  assert.deepEqual(await listedTablesResponse.json(), expectedTableOrder);

  const tableColumnsPath = `${workspaceTablesPath}/${createdTable.id}/columns`;
  const invalidColumnName = await request(tableColumnsPath, {
    body: { name: "   ", type: "TEXT" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidColumnName.status, 400);
  const oversizedColumnName = await request(tableColumnsPath, {
    body: { name: "C".repeat(101), type: "TEXT" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(oversizedColumnName.status, 400);
  const unsupportedColumnType = await request(tableColumnsPath, {
    body: { name: "Title", type: "FORMULA" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(unsupportedColumnType.status, 400);
  const extraColumnField = await request(tableColumnsPath, {
    body: { name: "Title", type: "TEXT", position: 1 },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(extraColumnField.status, 400);

  const createdColumns = [];
  for (const [name, type] of [
    ["  Title  ", "TEXT"],
    ["Estimate", "NUMBER"],
    ["Due date", "DATE"],
    ["Completed", "BOOLEAN"],
  ]) {
    const response = await request(tableColumnsPath, {
      body: { name, type },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    });
    assert.equal(response.status, 201);
    createdColumns.push(await response.json());
  }
  assert.equal(createdColumns[0].name, "Title");
  assert.deepEqual(
    createdColumns.map(({ type }) => type),
    ["TEXT", "NUMBER", "DATE", "BOOLEAN"],
  );
  assert.ok(createdColumns.every(({ tableId }) => tableId === createdTable.id));

  const formulaWithWrongType = await request(tableColumnsPath, {
    body: { name: "Invalid formula", type: "TEXT", formula: "1 + 1" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(formulaWithWrongType.status, 400);
  const formulaWithInvalidSyntax = await request(tableColumnsPath, {
    body: { name: "Invalid formula", type: "NUMBER", formula: "1 +" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(formulaWithInvalidSyntax.status, 400);
  const formulaWithTextReference = await request(tableColumnsPath, {
    body: {
      name: "Invalid formula",
      type: "NUMBER",
      formula: `@${createdColumns[0].id}`,
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(formulaWithTextReference.status, 400);

  const formulaColumnResponse = await request(tableColumnsPath, {
    body: {
      name: "Double estimate",
      type: "NUMBER",
      formula: `@${createdColumns[1].id} * 2`,
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(formulaColumnResponse.status, 201);
  const formulaColumn = await formulaColumnResponse.json();
  assert.equal(formulaColumn.formula, `@${createdColumns[1].id} * 2`);

  const formulaUpdateResponse = await request(
    `${tableColumnsPath}/${formulaColumn.id}`,
    {
      method: "PATCH",
      body: { formula: `@${createdColumns[1].id} + 1` },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(formulaUpdateResponse.status, 200);
  const updatedFormulaColumn = await formulaUpdateResponse.json();
  assert.equal(updatedFormulaColumn.formula, `@${createdColumns[1].id} + 1`);

  const divideFormulaResponse = await request(tableColumnsPath, {
    body: {
      name: "Divide by zero",
      type: "NUMBER",
      formula: `@${createdColumns[1].id} / 0`,
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(divideFormulaResponse.status, 201);
  const divideFormulaColumn = await divideFormulaResponse.json();

  const overflowFormulaResponse = await request(tableColumnsPath, {
    body: {
      name: "Large result",
      type: "NUMBER",
      formula: `@${createdColumns[1].id} * 1e308`,
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(overflowFormulaResponse.status, 201);
  const overflowFormulaColumn = await overflowFormulaResponse.json();

  const formulaSelfReference = await request(
    `${tableColumnsPath}/${formulaColumn.id}`,
    {
      method: "PATCH",
      body: { formula: `@${formulaColumn.id}` },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(formulaSelfReference.status, 400);

  const formulaRowsPath = `${workspaceTablesPath}/${createdTable.id}/rows`;
  const formulaRowCreate = await request(formulaRowsPath, {
    body: { values: { [formulaColumn.id]: 42 } },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(formulaRowCreate.status, 400);
  const formulaRowBulkCreate = await request(`${formulaRowsPath}/bulk`, {
    body: { rows: [{ values: { [formulaColumn.id]: 42 } }] },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(formulaRowBulkCreate.status, 400);
  const formulaRowUpdate = await request(`${formulaRowsPath}/${randomUUID()}`, {
    method: "PATCH",
    body: { values: { [formulaColumn.id]: 42 } },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(formulaRowUpdate.status, 400);

  const formulaReference = await request(tableColumnsPath, {
    body: {
      name: "Chained formula",
      type: "NUMBER",
      formula: `@${formulaColumn.id} + 1`,
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(formulaReference.status, 400);

  const secondTableColumnsPath = `${workspaceTablesPath}/${secondTable.id}/columns`;
  const secondTableNumberColumn = await request(secondTableColumnsPath, {
    body: { name: "Other estimate", type: "NUMBER" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(secondTableNumberColumn.status, 201);
  const otherTableColumn = await secondTableNumberColumn.json();
  const crossTableFormula = await request(tableColumnsPath, {
    body: {
      name: "Cross-table formula",
      type: "NUMBER",
      formula: `@${otherTableColumn.id}`,
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(crossTableFormula.status, 400);

  const listedColumnsResponse = await request(tableColumnsPath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(listedColumnsResponse.status, 200);
  const expectedColumnOrder = [
    ...createdColumns,
    updatedFormulaColumn,
    divideFormulaColumn,
    overflowFormulaColumn,
  ].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  );
  assert.deepEqual(await listedColumnsResponse.json(), expectedColumnOrder);

  const mismatchedWorkspaceColumns = await request(
    `/workspaces/00000000-0000-4000-8000-000000000003/tables/${createdTable.id}/columns`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(mismatchedWorkspaceColumns.status, 404);

  const tableRowsPath = `${workspaceTablesPath}/${createdTable.id}/rows`;
  const invalidRowsBody = await request(tableRowsPath, {
    body: { values: [], ignored: true },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidRowsBody.status, 400);
  const extraRowsField = await request(tableRowsPath, {
    body: { values: {}, metadata: "unexpected" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(extraRowsField.status, 400);
  const unknownRowColumn = await request(tableRowsPath, {
    body: {
      values: { "00000000-0000-4000-8000-000000000004": "Unknown" },
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(unknownRowColumn.status, 400);
  const prototypeKeyRowColumn = await request(tableRowsPath, {
    body: JSON.parse('{"values":{"__proto__":"Unknown"}}'),
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(prototypeKeyRowColumn.status, 400);

  const [textColumn, numberColumn, dateColumn, booleanColumn] = createdColumns;
  const invalidTextValue = await request(tableRowsPath, {
    body: { values: { [textColumn.id]: 42 } },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidTextValue.status, 400);
  const invalidNumberValue = await request(tableRowsPath, {
    body: { values: { [numberColumn.id]: "42" } },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidNumberValue.status, 400);
  const invalidDateValue = await request(tableRowsPath, {
    body: { values: { [dateColumn.id]: "2026-02-30" } },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidDateValue.status, 400);
  const invalidBooleanValue = await request(tableRowsPath, {
    body: { values: { [booleanColumn.id]: "true" } },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidBooleanValue.status, 400);
  const nullRowValue = await request(tableRowsPath, {
    body: { values: { [textColumn.id]: null } },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nullRowValue.status, 400);

  const rowValues = {
    [textColumn.id]: "First item",
    [numberColumn.id]: 12.5,
    [dateColumn.id]: "2026-12-10",
    [booleanColumn.id]: true,
  };
  const firstRowResponse = await request(tableRowsPath, {
    body: { values: rowValues },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(firstRowResponse.status, 201);
  const firstRow = await firstRowResponse.json();
  assert.equal(firstRow.tableId, createdTable.id);
  assert.deepEqual(firstRow.values, {
    ...rowValues,
    [formulaColumn.id]: 13.5,
  });
  assert.deepEqual(firstRow.formulaErrors, {
    [divideFormulaColumn.id]: "#DIV/0!",
    [overflowFormulaColumn.id]: "#NUM!",
  });
  assert.equal(firstRow.createdAt, firstRow.updatedAt);
  assert.deepEqual(
    await prisma.tableRow.findUnique({ where: { id: firstRow.id } }),
    {
      id: firstRow.id,
      tableId: createdTable.id,
      values: rowValues,
      createdAt: new Date(firstRow.createdAt),
      updatedAt: new Date(firstRow.updatedAt),
    },
  );

  const emptyRowResponse = await request(tableRowsPath, {
    body: { values: {} },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(emptyRowResponse.status, 201);
  const emptyRow = await emptyRowResponse.json();
  assert.deepEqual(emptyRow.values, {});
  assert.equal(emptyRow.formulaErrors, undefined);

  const listedRowsResponse = await request(tableRowsPath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(listedRowsResponse.status, 200);
  const expectedRowOrder = [firstRow, emptyRow].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  );
  assert.deepEqual(await listedRowsResponse.json(), expectedRowOrder);

  const mismatchedWorkspaceRows = await request(
    `/workspaces/00000000-0000-4000-8000-000000000003/tables/${createdTable.id}/rows`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(mismatchedWorkspaceRows.status, 404);

  const bulkRowsPath = `${tableRowsPath}/bulk`;
  const unauthenticatedBulkRows = await request(bulkRowsPath, {
    body: { rows: [{ values: {} }] },
    origin: "http://localhost:3000",
  });
  assert.equal(unauthenticatedBulkRows.status, 401);
  const emptyBulkRows = await request(bulkRowsPath, {
    body: { rows: [] },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(emptyBulkRows.status, 400);
  const oversizedBulkRows = await request(bulkRowsPath, {
    body: { rows: Array.from({ length: 101 }, () => ({ values: {} })) },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(oversizedBulkRows.status, 400);
  const mismatchedWorkspaceBulkRows = await request(
    `/workspaces/00000000-0000-4000-8000-000000000003/tables/${createdTable.id}/rows/bulk`,
    {
      body: { rows: [{ values: {} }] },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(mismatchedWorkspaceBulkRows.status, 404);

  const rowsBeforeInvalidBatch = await prisma.tableRow.count({
    where: { tableId: createdTable.id },
  });
  const invalidBulkRows = await request(bulkRowsPath, {
    body: {
      rows: [
        { values: { [textColumn.id]: "Must roll back" } },
        { values: { [numberColumn.id]: "not a number" } },
      ],
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidBulkRows.status, 400);
  assert.equal(
    await prisma.tableRow.count({ where: { tableId: createdTable.id } }),
    rowsBeforeInvalidBatch,
  );

  const validBulkRows = await request(bulkRowsPath, {
    body: {
      rows: [
        { values: { [textColumn.id]: "Batch first", [numberColumn.id]: 2 } },
        {
          values: {
            [textColumn.id]: "Batch second",
            [booleanColumn.id]: false,
          },
        },
      ],
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(validBulkRows.status, 201);
  const createdBulkRows = await validBulkRows.json();
  assert.equal(createdBulkRows.length, 2);
  assert.ok(createdBulkRows.every((row) => row.tableId === createdTable.id));
  assert.deepEqual(
    createdBulkRows.map((row) => row.values),
    [
      {
        [textColumn.id]: "Batch first",
        [numberColumn.id]: 2,
        [formulaColumn.id]: 3,
      },
      { [textColumn.id]: "Batch second", [booleanColumn.id]: false },
    ],
  );
  assert.deepEqual(createdBulkRows[0].formulaErrors, {
    [divideFormulaColumn.id]: "#DIV/0!",
    [overflowFormulaColumn.id]: "#NUM!",
  });
  assert.equal(createdBulkRows[1].formulaErrors, undefined);
  assert.equal(
    await prisma.tableRow.count({ where: { tableId: createdTable.id } }),
    rowsBeforeInvalidBatch + 2,
  );
  for (const row of createdBulkRows) {
    const cleanup = await request(`${tableRowsPath}/${row.id}`, {
      method: "DELETE",
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    });
    assert.equal(cleanup.status, 204);
  }

  const invalidRowUpdateType = await request(
    `${tableRowsPath}/${firstRow.id}`,
    {
      method: "PATCH",
      body: { values: { [numberColumn.id]: "not a number" } },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(invalidRowUpdateType.status, 400);
  const extraRowUpdateField = await request(`${tableRowsPath}/${firstRow.id}`, {
    method: "PATCH",
    body: { values: {}, replace: false },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(extraRowUpdateField.status, 400);

  const updatedValues = {
    [textColumn.id]: "Updated item",
    [numberColumn.id]: 4,
    [booleanColumn.id]: false,
  };
  const updateRowResponse = await request(`${tableRowsPath}/${firstRow.id}`, {
    method: "PATCH",
    body: { values: updatedValues },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(updateRowResponse.status, 200);
  const updatedRow = await updateRowResponse.json();
  assert.deepEqual(updatedRow.values, {
    ...updatedValues,
    [formulaColumn.id]: 5,
  });
  assert.deepEqual(updatedRow.formulaErrors, {
    [divideFormulaColumn.id]: "#DIV/0!",
    [overflowFormulaColumn.id]: "#NUM!",
  });
  assert.equal(updatedRow.id, firstRow.id);
  assert.equal(updatedRow.tableId, createdTable.id);
  assert.deepEqual(
    await prisma.tableRow.findUnique({ where: { id: firstRow.id } }),
    {
      id: firstRow.id,
      tableId: createdTable.id,
      values: updatedValues,
      createdAt: new Date(updatedRow.createdAt),
      updatedAt: new Date(updatedRow.updatedAt),
    },
  );

  const mismatchedTableRowUpdate = await request(
    `${workspaceTablesPath}/${secondTable.id}/rows/${firstRow.id}`,
    {
      method: "PATCH",
      body: { values: {} },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(mismatchedTableRowUpdate.status, 404);
  const mismatchedTableRowDelete = await request(
    `${workspaceTablesPath}/${secondTable.id}/rows/${firstRow.id}`,
    {
      method: "DELETE",
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(mismatchedTableRowDelete.status, 404);

  const deleteRowResponse = await request(`${tableRowsPath}/${emptyRow.id}`, {
    method: "DELETE",
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(deleteRowResponse.status, 204);
  assert.equal(
    await prisma.tableRow.findUnique({ where: { id: emptyRow.id } }),
    null,
  );
  const rowsAfterDelete = await request(tableRowsPath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(rowsAfterDelete.status, 200);
  assert.deepEqual(await rowsAfterDelete.json(), [updatedRow]);

  const clearedFormulaResponse = await request(
    `${tableColumnsPath}/${formulaColumn.id}`,
    {
      method: "PATCH",
      body: { formula: null },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(clearedFormulaResponse.status, 200);
  assert.equal((await clearedFormulaResponse.json()).formula, null);

  const repeatedRowDelete = await request(`${tableRowsPath}/${emptyRow.id}`, {
    method: "DELETE",
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(repeatedRowDelete.status, 404);

  const unauthenticatedRead = await request(`/workspaces/${workspace.id}`, {
    method: "GET",
  });
  assert.equal(unauthenticatedRead.status, 401);

  const ownerMembership = await prisma.workspaceMembership.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: workspace.id,
        userId: responseUser.id,
      },
    },
  });
  assert.ok(ownerMembership);
  const storedWorkspace = await prisma.workspace.findUnique({
    where: { id: workspace.id },
  });
  assert.ok(storedWorkspace);

  const workspaceRead = await request(`/workspaces/${workspace.id}`, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(workspaceRead.status, 200);
  assert.deepEqual(await workspaceRead.json(), {
    id: workspace.id,
    name: "Private integration workspace",
    createdAt: storedWorkspace.createdAt.toISOString(),
  });

  const ownerWorkspaceList = await request("/workspaces", {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(ownerWorkspaceList.status, 200);
  assert.deepEqual(await ownerWorkspaceList.json(), [
    {
      id: workspace.id,
      name: "Private integration workspace",
      createdAt: storedWorkspace.createdAt.toISOString(),
    },
  ]);

  const extraWorkspaceField = await request("/workspaces", {
    method: "POST",
    body: { name: "Invalid workspace", ownerId: responseUser.id },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(extraWorkspaceField.status, 400);

  const otherEmail = `nonmember-${randomUUID()}@example.com`;
  const otherPassword = "Another fictional workspace passphrase";
  const otherSalt = Buffer.alloc(16, 9);
  const otherHash = await deriveArgon2id(otherPassword, otherSalt);
  const encode = (value) => value.toString("base64").replace(/=+$/, "");
  await prisma.user.create({
    data: {
      email: otherEmail,
      passwordHash: `$argon2id$v=19$m=19456,t=2,p=1$${encode(otherSalt)}$${encode(otherHash)}`,
    },
  });
  const otherLogin = await request("/auth/login", {
    body: {
      email: otherEmail,
      password: otherPassword,
    },
    origin: "http://localhost:3000",
  });
  assert.equal(otherLogin.status, 201);
  const otherCookieHeader = otherLogin.headers.get("set-cookie");
  assert.ok(otherCookieHeader?.startsWith(`${cookieName}=`));
  const otherCookie = otherCookieHeader.split(";")[0];
  const nonMemberRead = await request(`/workspaces/${workspace.id}`, {
    method: "GET",
    cookie: otherCookie,
  });
  assert.equal(nonMemberRead.status, 404);
  const nonMemberTaskAnalytics = await request(
    `/workspaces/${workspace.id}/analytics/tasks`,
    { method: "GET", cookie: otherCookie },
  );
  assert.equal(nonMemberTaskAnalytics.status, 404);
  const nonMemberTaskActivity = await request(
    `/workspaces/${workspace.id}/analytics/tasks/activity`,
    { method: "GET", cookie: otherCookie },
  );
  assert.equal(nonMemberTaskActivity.status, 404);
  const nonMemberTables = await request(workspaceTablesPath, {
    method: "GET",
    cookie: otherCookie,
  });
  assert.equal(nonMemberTables.status, 404);
  const nonMemberTableCreate = await request(workspaceTablesPath, {
    body: { name: "Private" },
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberTableCreate.status, 404);
  const nonMemberColumns = await request(tableColumnsPath, {
    method: "GET",
    cookie: otherCookie,
  });
  assert.equal(nonMemberColumns.status, 404);
  const nonMemberColumnCreate = await request(tableColumnsPath, {
    body: { name: "Private", type: "TEXT" },
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberColumnCreate.status, 404);
  const nonMemberFormulaUpdate = await request(
    `${tableColumnsPath}/${formulaColumn.id}`,
    {
      method: "PATCH",
      body: { formula: null },
      cookie: otherCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(nonMemberFormulaUpdate.status, 404);
  const nonMemberRows = await request(tableRowsPath, {
    method: "GET",
    cookie: otherCookie,
  });
  assert.equal(nonMemberRows.status, 404);
  const nonMemberRowCreate = await request(tableRowsPath, {
    body: { values: {} },
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberRowCreate.status, 404);
  const nonMemberBulkRowCreate = await request(`${tableRowsPath}/bulk`, {
    body: { rows: [{ values: {} }] },
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberBulkRowCreate.status, 404);
  const nonMemberRowUpdate = await request(`${tableRowsPath}/${firstRow.id}`, {
    method: "PATCH",
    body: { values: {} },
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberRowUpdate.status, 404);
  const nonMemberRowDelete = await request(`${tableRowsPath}/${firstRow.id}`, {
    method: "DELETE",
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberRowDelete.status, 404);

  const workspaceEventsPath = `/workspaces/${workspace.id}/events`;
  const unauthenticatedEvents = await request(workspaceEventsPath, {
    method: "GET",
  });
  assert.equal(unauthenticatedEvents.status, 401);
  const unauthenticatedEventCreate = await request(workspaceEventsPath, {
    body: { title: "Planning", eventDate: "2026-12-12" },
    origin: "http://localhost:3000",
  });
  assert.equal(unauthenticatedEventCreate.status, 401);

  const invalidEventDate = await request(workspaceEventsPath, {
    body: { title: "Invalid date", eventDate: "2026-02-30" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidEventDate.status, 400);
  const invalidEventTitle = await request(workspaceEventsPath, {
    body: { title: "   ", eventDate: "2026-12-12" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidEventTitle.status, 400);
  const oversizedEventTitle = await request(workspaceEventsPath, {
    body: { title: "E".repeat(101), eventDate: "2026-12-12" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(oversizedEventTitle.status, 400);
  const extraEventField = await request(workspaceEventsPath, {
    body: {
      title: "Planning",
      eventDate: "2026-12-12",
      ownerId: responseUser.id,
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(extraEventField.status, 400);

  const laterEventResponse = await request(workspaceEventsPath, {
    body: { title: "  Planning  ", eventDate: "2026-12-12" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(laterEventResponse.status, 201);
  const laterEvent = await laterEventResponse.json();
  assert.equal(laterEvent.title, "Planning");
  assert.equal(laterEvent.eventDate, "2026-12-12");
  assert.equal(laterEvent.workspaceId, workspace.id);

  const earlierEventResponse = await request(workspaceEventsPath, {
    body: { title: "Kickoff", eventDate: "2026-12-09" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(earlierEventResponse.status, 201);
  const earlierEvent = await earlierEventResponse.json();
  assert.equal(earlierEvent.eventDate, "2026-12-09");

  const listedEventsResponse = await request(workspaceEventsPath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(listedEventsResponse.status, 200);
  const listedEvents = await listedEventsResponse.json();
  assert.deepEqual(
    listedEvents.map((event) => event.id),
    [earlierEvent.id, laterEvent.id],
  );
  assert.deepEqual(
    listedEvents.map((event) => event.eventDate),
    ["2026-12-09", "2026-12-12"],
  );

  const nonMemberEvents = await request(workspaceEventsPath, {
    method: "GET",
    cookie: otherCookie,
  });
  assert.equal(nonMemberEvents.status, 404);
  const nonMemberEventCreate = await request(workspaceEventsPath, {
    body: { title: "Private event", eventDate: "2026-12-12" },
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberEventCreate.status, 404);

  const eventPath = `${workspaceEventsPath}/${laterEvent.id}`;
  assert.equal(
    (
      await request(eventPath, {
        method: "DELETE",
        origin: "http://localhost:3000",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request(eventPath, {
        method: "DELETE",
        cookie: sessionCookie,
        origin: "https://example.test",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(eventPath, {
        method: "DELETE",
        cookie: otherCookie,
        origin: "http://localhost:3000",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request(eventPath, {
        method: "DELETE",
        cookie: sessionCookie,
        origin: "http://localhost:3000",
      })
    ).status,
    204,
  );
  assert.equal(
    (
      await request(eventPath, {
        method: "DELETE",
        cookie: sessionCookie,
        origin: "http://localhost:3000",
      })
    ).status,
    404,
  );
  const remainingEvents = await request(workspaceEventsPath, {
    method: "GET",
    cookie: sessionCookie,
  });
  assert.equal(remainingEvents.status, 200);
  assert.deepEqual(
    (await remainingEvents.json()).map(({ id }) => id),
    [earlierEvent.id],
  );

  const workspaceFinancePath = `/workspaces/${workspace.id}/finance/transactions`;
  const unauthenticatedFinanceList = await request(workspaceFinancePath, {
    method: "GET",
  });
  assert.equal(unauthenticatedFinanceList.status, 401);
  const unauthenticatedFinanceCreate = await request(workspaceFinancePath, {
    body: {
      type: "EXPENSE",
      amountCents: 1250,
      category: "Food",
      transactionDate: "2026-12-12",
    },
    origin: "http://localhost:3000",
  });
  assert.equal(unauthenticatedFinanceCreate.status, 401);

  const financeInput = {
    type: "EXPENSE",
    amountCents: 1250,
    category: "  Food  ",
    transactionDate: "2026-12-12",
    description: "  Lunch  ",
  };
  for (const invalidInput of [
    { ...financeInput, type: "TRANSFER" },
    { ...financeInput, amountCents: 0 },
    { ...financeInput, amountCents: 12.5 },
    { ...financeInput, amountCents: 2_147_483_648 },
    { ...financeInput, category: "   " },
    { ...financeInput, category: "C".repeat(51) },
    { ...financeInput, transactionDate: "2026-02-30" },
    { ...financeInput, description: "D".repeat(501) },
    { ...financeInput, userId: responseUser.id },
  ]) {
    const invalidFinanceTransaction = await request(workspaceFinancePath, {
      body: invalidInput,
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    });
    assert.equal(invalidFinanceTransaction.status, 400);
  }

  const expenseResponse = await request(workspaceFinancePath, {
    body: financeInput,
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(expenseResponse.status, 201);
  const expense = await expenseResponse.json();
  assert.equal(expense.type, "EXPENSE");
  assert.equal(expense.amountCents, 1250);
  assert.equal(expense.category, "Food");
  assert.equal(expense.transactionDate, "2026-12-12");
  assert.equal(expense.description, "Lunch");
  assert.equal(expense.workspaceId, workspace.id);

  const incomeResponse = await request(workspaceFinancePath, {
    body: {
      type: "INCOME",
      amountCents: 250000,
      category: "Salary",
      transactionDate: "2026-12-15",
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(incomeResponse.status, 201);
  const income = await incomeResponse.json();
  assert.equal(income.description, null);

  const siblingFinanceWorkspace = await prisma.workspace.create({
    data: {
      name: "Finance isolation fixture",
      memberships: { create: { userId: responseUser.id } },
      financeTransactions: {
        create: {
          type: "INCOME",
          amountCents: 9900,
          category: "Private",
          transactionDate: new Date("2026-12-14T00:00:00.000Z"),
        },
      },
    },
    include: { financeTransactions: { select: { id: true } } },
  });

  const financeListResponse = await request(workspaceFinancePath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(financeListResponse.status, 200);
  assert.deepEqual(
    (await financeListResponse.json()).map(({ id }) => id),
    [income.id, expense.id],
  );
  const siblingFinanceList = await request(
    `/workspaces/${siblingFinanceWorkspace.id}/finance/transactions`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.deepEqual(
    (await siblingFinanceList.json()).map(({ id }) => id),
    [siblingFinanceWorkspace.financeTransactions[0].id],
  );

  const financeUpdatePath = `${workspaceFinancePath}/${expense.id}`;
  const unauthenticatedFinanceUpdate = await request(financeUpdatePath, {
    method: "PATCH",
    body: { amountCents: 1500 },
    origin: "http://localhost:3000",
  });
  assert.equal(unauthenticatedFinanceUpdate.status, 401);
  const invalidFinanceOrigin = await request(financeUpdatePath, {
    method: "PATCH",
    body: { amountCents: 1500 },
    cookie: ownerCookie,
    origin: "https://example.test",
  });
  assert.equal(invalidFinanceOrigin.status, 403);
  const emptyFinanceUpdate = await request(financeUpdatePath, {
    method: "PATCH",
    body: {},
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(emptyFinanceUpdate.status, 400);
  const financeUpdateResponse = await request(financeUpdatePath, {
    method: "PATCH",
    body: { amountCents: 1500, category: "Dining", description: "" },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(financeUpdateResponse.status, 200);
  const updatedExpense = await financeUpdateResponse.json();
  assert.equal(updatedExpense.amountCents, 1500);
  assert.equal(updatedExpense.category, "Dining");
  assert.equal(updatedExpense.description, null);

  const nonMemberFinanceList = await request(workspaceFinancePath, {
    method: "GET",
    cookie: otherCookie,
  });
  assert.equal(nonMemberFinanceList.status, 404);
  const nonMemberFinanceCreate = await request(workspaceFinancePath, {
    body: financeInput,
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberFinanceCreate.status, 404);
  const nonMemberFinanceUpdate = await request(financeUpdatePath, {
    method: "PATCH",
    body: { amountCents: 2000 },
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberFinanceUpdate.status, 404);

  const financeDeletePath = `${workspaceFinancePath}/${income.id}`;
  const unauthenticatedFinanceDelete = await request(financeDeletePath, {
    method: "DELETE",
    origin: "http://localhost:3000",
  });
  assert.equal(unauthenticatedFinanceDelete.status, 401);
  const nonMemberFinanceDelete = await request(financeDeletePath, {
    method: "DELETE",
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberFinanceDelete.status, 404);
  const financeDelete = await request(financeDeletePath, {
    method: "DELETE",
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(financeDelete.status, 204);
  const missingFinanceDelete = await request(financeDeletePath, {
    method: "DELETE",
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(missingFinanceDelete.status, 404);
  const remainingFinanceRecords = await request(workspaceFinancePath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.deepEqual(
    (await remainingFinanceRecords.json()).map(({ id }) => id),
    [expense.id],
  );
  assert.equal(
    await prisma.financeTransaction.count({
      where: { workspaceId: workspace.id },
    }),
    1,
  );
  await prisma.financeTransaction.delete({ where: { id: expense.id } });
  await prisma.workspace.delete({ where: { id: siblingFinanceWorkspace.id } });

  const installmentsPath = `${workspaceFinancePath}/installments`;
  const installmentBody = {
    type: "EXPENSE",
    amountCents: 13000,
    category: "Gym",
    transactionDate: "2028-01-31",
    installmentCount: 6,
  };
  const createInstallments = (body, cookie, origin = "http://localhost:3000") =>
    request(installmentsPath, { body, cookie, origin });
  assert.equal((await createInstallments(installmentBody)).status, 401);
  assert.equal((await createInstallments(installmentBody, otherCookie)).status, 404);
  assert.equal(
    (await createInstallments(installmentBody, ownerCookie, "https://example.test")).status,
    403,
  );
  for (const invalid of [
    { ...installmentBody, installmentCount: 1 },
    { ...installmentBody, installmentCount: 121 },
    { ...installmentBody, installmentCount: "6" },
    { ...installmentBody, transactionDate: "9999-12-31" },
  ]) {
    assert.equal((await createInstallments(invalid, ownerCookie)).status, 400);
  }
  assert.equal(await prisma.financeTransaction.count({ where: { workspaceId: workspace.id } }), 0);
  const scheduledExpense = await createInstallments(installmentBody, ownerCookie);
  assert.equal(scheduledExpense.status, 201);
  const installments = await scheduledExpense.json();
  assert.deepEqual(installments.map(({ transactionDate, amountCents }) => [transactionDate, amountCents]), [
    ["2028-01-31", 13000],
    ["2028-02-29", 13000],
    ["2028-03-31", 13000],
    ["2028-04-30", 13000],
    ["2028-05-31", 13000],
    ["2028-06-30", 13000],
  ]);
  const scheduledIncome = await createInstallments(
    { ...installmentBody, type: "INCOME", category: "Contract", installmentCount: 2 },
    ownerCookie,
  );
  assert.equal(scheduledIncome.status, 201);
  assert.equal((await scheduledIncome.json()).every(({ type }) => type === "INCOME"), true);
  assert.equal(await prisma.financeTransaction.count({ where: { workspaceId: workspace.id } }), 8);
  assert.equal(
    (await request(`${workspaceFinancePath}/${installments[0].id}`, {
      method: "DELETE", cookie: ownerCookie, origin: "http://localhost:3000",
    })).status,
    204,
  );
  assert.equal(await prisma.financeTransaction.count({ where: { workspaceId: workspace.id } }), 7);
  await prisma.financeTransaction.deleteMany({ where: { workspaceId: workspace.id } });

  const emptyWorkspaceList = await request("/workspaces", {
    method: "GET",
    cookie: otherCookie,
  });
  assert.equal(emptyWorkspaceList.status, 200);
  assert.deepEqual(await emptyWorkspaceList.json(), []);

  const unauthenticatedProjectList = await request(
    `/workspaces/${workspace.id}/projects`,
    { method: "GET" },
  );
  assert.equal(unauthenticatedProjectList.status, 401);

  const unauthenticatedProjectCreate = await request(
    `/workspaces/${workspace.id}/projects`,
    {
      method: "POST",
      body: { name: "Private project" },
      origin: "http://localhost:3000",
    },
  );
  assert.equal(unauthenticatedProjectCreate.status, 401);

  const projectResponse = await request(
    `/workspaces/${workspace.id}/projects`,
    {
      method: "POST",
      body: { name: "  First project  " },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(projectResponse.status, 201);
  const project = await projectResponse.json();
  assert.equal(project.name, "First project");
  assert.equal(project.workspaceId, workspace.id);

  const invalidProject = await request(`/workspaces/${workspace.id}/projects`, {
    method: "POST",
    body: { name: "   " },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidProject.status, 400);

  const unauthenticatedProjectRead = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    { method: "GET" },
  );
  assert.equal(unauthenticatedProjectRead.status, 401);

  const projectDetailResponse = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(projectDetailResponse.status, 200);
  assert.equal((await projectDetailResponse.json()).name, "First project");

  const updateResponse = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    {
      method: "PATCH",
      body: { name: "  Updated project  " },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(updateResponse.status, 200);
  assert.equal((await updateResponse.json()).name, "Updated project");

  const invalidUpdate = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    {
      method: "PATCH",
      body: { name: " " },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(invalidUpdate.status, 400);

  const unauthenticatedProjectUpdate = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    {
      method: "PATCH",
      body: { name: "Unauthorized update" },
      origin: "http://localhost:3000",
    },
  );
  assert.equal(unauthenticatedProjectUpdate.status, 401);

  const ownerProjectsResponse = await request(
    `/workspaces/${workspace.id}/projects`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(ownerProjectsResponse.status, 200);
  const ownerProjects = await ownerProjectsResponse.json();
  assert.deepEqual(
    ownerProjects.map(({ id, workspaceId, name }) => ({
      id,
      workspaceId,
      name,
    })),
    [{ id: project.id, workspaceId: workspace.id, name: "Updated project" }],
  );

  const unauthenticatedTaskList = await request(
    `/workspaces/${workspace.id}/projects/${project.id}/tasks`,
    { method: "GET" },
  );
  assert.equal(unauthenticatedTaskList.status, 401);

  const unauthenticatedTaskCreate = await request(
    `/workspaces/${workspace.id}/projects/${project.id}/tasks`,
    {
      method: "POST",
      body: { title: "Private task" },
      origin: "http://localhost:3000",
    },
  );
  assert.equal(unauthenticatedTaskCreate.status, 401);

  const taskResponse = await request(
    `/workspaces/${workspace.id}/projects/${project.id}/tasks`,
    {
      method: "POST",
      body: { title: "  Review project plan  ", dueDate: "2026-02-28" },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(taskResponse.status, 201);
  const task = await taskResponse.json();
  assert.equal(task.title, "Review project plan");
  assert.equal(task.projectId, project.id);
  assert.equal(task.status, "TODO");
  assert.equal(task.priority, "MEDIUM");
  assert.equal(task.dueDate, "2026-02-28");

  const assistantSummaryPath = `/workspaces/${workspace.id}/assistant/summary`;
  const unauthenticatedAssistantSummary = await request(
    assistantSummaryPath,
    {},
  );
  assert.equal(unauthenticatedAssistantSummary.status, 401);
  const nonMemberAssistantSummary = await request(assistantSummaryPath, {
    cookie: otherCookie,
  });
  assert.equal(nonMemberAssistantSummary.status, 404);
  const freeFormAssistantPrompt = await request(assistantSummaryPath, {
    body: { prompt: "Return private descriptions." },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(freeFormAssistantPrompt.status, 400);
  const ownerAssistantSummary = await request(assistantSummaryPath, {
    cookie: ownerCookie,
  });
  assert.equal(ownerAssistantSummary.status, 200);
  const assistantSummary = await ownerAssistantSummary.json();
  assert.deepEqual(Object.keys(assistantSummary).sort(), [
    "suggestions",
    "summary",
    "taskCount",
  ]);
  assert.equal(assistantSummary.taskCount, 1);
  assert.match(assistantSummary.summary, /1 tarefa está a fazer/);
  assert.equal(assistantSummary.suggestions.length, 1);
  assert.equal(assistantSummary.suggestions[0].taskId, task.id);
  assert.equal(assistantSummary.suggestions[0].title, task.title);
  assert.match(assistantSummary.suggestions[0].reason, /prioridade média/);

  const englishAssistantSummary = await request(assistantSummaryPath, {
    body: { locale: "en" },
    cookie: ownerCookie,
  });
  assert.equal(englishAssistantSummary.status, 200);
  const englishAssistantData = await englishAssistantSummary.json();
  assert.match(englishAssistantData.summary, /1 task is to do/);
  assert.match(englishAssistantData.suggestions[0].reason, /medium-priority/);

  const taskDetailPath = `/workspaces/${workspace.id}/projects/${project.id}/tasks/${task.id}`;
  const unauthenticatedTaskRead = await request(taskDetailPath, {
    method: "GET",
  });
  assert.equal(unauthenticatedTaskRead.status, 401);

  const taskDetail = await request(taskDetailPath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(taskDetail.status, 200);
  const initialTaskDetail = await taskDetail.json();
  assert.equal(initialTaskDetail.status, "TODO");
  assert.equal(initialTaskDetail.dueDate, "2026-02-28");

  const updateTask = async (body) =>
    request(taskDetailPath, {
      method: "PATCH",
      body,
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    });
  const updatedTaskResponse = await updateTask({
    title: "  Updated project plan  ",
    status: "IN_PROGRESS",
    priority: "HIGH",
    dueDate: "2026-03-15",
  });
  assert.equal(updatedTaskResponse.status, 200);
  assert.deepEqual(
    (({ title, status, priority, dueDate }) => ({
      title,
      status,
      priority,
      dueDate,
    }))(await updatedTaskResponse.json()),
    {
      title: "Updated project plan",
      status: "IN_PROGRESS",
      priority: "HIGH",
      dueDate: "2026-03-15",
    },
  );

  for (const status of ["TODO", "IN_PROGRESS", "DONE"]) {
    const response = await updateTask({ status });
    assert.equal(response.status, 200);
  }
  for (const priority of ["LOW", "MEDIUM", "HIGH"]) {
    const response = await updateTask({ priority });
    assert.equal(response.status, 200);
  }

  for (const body of [
    { title: " " },
    { status: "BLOCKED" },
    { priority: "URGENT" },
    { dueDate: "2026-3-15" },
    { dueDate: "2026-02-30" },
    { dueDate: "2026-03-15T00:00:00.000Z" },
    {},
  ]) {
    const response = await updateTask(body);
    assert.equal(response.status, 400);
  }

  const clearDueDateResponse = await updateTask({ dueDate: null });
  assert.equal(clearDueDateResponse.status, 200);
  assert.equal((await clearDueDateResponse.json()).dueDate, null);
  const restoreDueDateResponse = await updateTask({ dueDate: "2026-03-15" });
  assert.equal(restoreDueDateResponse.status, 200);
  assert.equal((await restoreDueDateResponse.json()).dueDate, "2026-03-15");
  const leapDayResponse = await updateTask({ dueDate: "2024-02-29" });
  assert.equal(leapDayResponse.status, 200);
  assert.equal((await leapDayResponse.json()).dueDate, "2024-02-29");
  const finalDueDateResponse = await updateTask({ dueDate: "2026-03-15" });
  assert.equal(finalDueDateResponse.status, 200);
  assert.equal((await finalDueDateResponse.json()).dueDate, "2026-03-15");

  const unauthenticatedTaskUpdate = await request(taskDetailPath, {
    method: "PATCH",
    body: { status: "DONE" },
    origin: "http://localhost:3000",
  });
  assert.equal(unauthenticatedTaskUpdate.status, 401);

  const siblingProjectResponse = await request(
    `/workspaces/${workspace.id}/projects`,
    {
      body: { name: "Second project" },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(siblingProjectResponse.status, 201);
  const siblingProject = await siblingProjectResponse.json();

  const dateAtUtcOffset = (offsetDays) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + offsetDays);
    return date.toISOString().slice(0, 10);
  };
  const siblingTasksPath = `/workspaces/${workspace.id}/projects/${siblingProject.id}/tasks`;
  const dueTodayTaskResponse = await request(siblingTasksPath, {
    body: { title: "Due today", dueDate: dateAtUtcOffset(0) },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(dueTodayTaskResponse.status, 201);
  const dueTodayTask = await dueTodayTaskResponse.json();
  const dueTodayTaskUpdate = await request(
    `${siblingTasksPath}/${dueTodayTask.id}`,
    {
      method: "PATCH",
      body: { status: "IN_PROGRESS" },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(dueTodayTaskUpdate.status, 200);

  const overdueTaskResponse = await request(siblingTasksPath, {
    body: { title: "Overdue task", dueDate: dateAtUtcOffset(-1) },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(overdueTaskResponse.status, 201);

  const taskAnalyticsResponse = await request(
    `/workspaces/${workspace.id}/analytics/tasks`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(taskAnalyticsResponse.status, 200);
  const taskAnalytics = await taskAnalyticsResponse.json();
  assert.deepEqual(Object.keys(taskAnalytics).sort(), [
    "completionRate",
    "countsByStatus",
    "overdueTasks",
    "totalTasks",
  ]);
  assert.deepEqual(taskAnalytics, {
    totalTasks: 3,
    countsByStatus: { TODO: 1, IN_PROGRESS: 1, DONE: 1 },
    completionRate: 33.3,
    overdueTasks: 1,
  });
  const projectTaskAnalyticsResponse = await request(
    `/workspaces/${workspace.id}/analytics/tasks?projectId=${project.id}`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(projectTaskAnalyticsResponse.status, 200);
  assert.deepEqual(await projectTaskAnalyticsResponse.json(), {
    totalTasks: 1,
    countsByStatus: { TODO: 0, IN_PROGRESS: 0, DONE: 1 },
    completionRate: 100,
    overdueTasks: 0,
  });
  const invalidProjectTaskAnalytics = await request(
    `/workspaces/${workspace.id}/analytics/tasks?projectId=invalid`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(invalidProjectTaskAnalytics.status, 404);
  const taskActivityResponse = await request(
    `/workspaces/${workspace.id}/analytics/tasks/activity`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(taskActivityResponse.status, 200);
  const taskActivity = await taskActivityResponse.json();
  const nowUtc = new Date();
  const currentMonth = nowUtc.toISOString().slice(0, 7);
  const previousMonth = new Date(
    Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth() - 1, 1),
  )
    .toISOString()
    .slice(0, 7);
  const lastReportedMonth = taskActivity.at(-1)?.month;
  assert.ok([currentMonth, previousMonth].includes(lastReportedMonth));
  const reportedEnd = new Date(`${lastReportedMonth}-01T00:00:00.000Z`);
  const expectedMonths = Array.from({ length: 12 }, (_, index) => {
    const month = new Date(
      Date.UTC(
        reportedEnd.getUTCFullYear(),
        reportedEnd.getUTCMonth() - 11 + index,
        1,
      ),
    );
    return month.toISOString().slice(0, 7);
  });
  assert.deepEqual(
    taskActivity.map(({ month }) => month),
    expectedMonths,
  );
  assert.deepEqual(Object.keys(taskActivity[0]).sort(), [
    "createdTasks",
    "month",
  ]);
  assert.equal(
    taskActivity.reduce((total, item) => total + item.createdTasks, 0),
    3,
  );
  for (const months of [3, 6, 12]) {
    const rangedActivityResponse = await request(
      `/workspaces/${workspace.id}/analytics/tasks/activity?months=${months}`,
      { method: "GET", cookie: ownerCookie },
    );
    assert.equal(rangedActivityResponse.status, 200);
    const rangedActivity = await rangedActivityResponse.json();
    assert.equal(rangedActivity.length, months);
    assert.equal(rangedActivity.at(-1).month, taskActivity.at(-1).month);
    assert.ok(
      rangedActivity.every(
        (point, index) =>
          index === 0 || rangedActivity[index - 1].month < point.month,
      ),
    );
  }
  const filteredRangedActivityResponse = await request(
    `/workspaces/${workspace.id}/analytics/tasks/activity?projectId=${project.id}&months=3`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(filteredRangedActivityResponse.status, 200);
  const filteredRangedActivity = await filteredRangedActivityResponse.json();
  assert.equal(filteredRangedActivity.length, 3);
  assert.equal(
    filteredRangedActivity.reduce(
      (total, item) => total + item.createdTasks,
      0,
    ),
    1,
  );
  for (const months of ["", "0", "4", "13", "abc"]) {
    const invalidActivityRange = await request(
      `/workspaces/${workspace.id}/analytics/tasks/activity?months=${months}`,
      { method: "GET", cookie: ownerCookie },
    );
    assert.equal(invalidActivityRange.status, 400);
  }
  const repeatedActivityRange = await request(
    `/workspaces/${workspace.id}/analytics/tasks/activity?months=3&months=6`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(repeatedActivityRange.status, 400);
  const projectTaskActivityResponse = await request(
    `/workspaces/${workspace.id}/analytics/tasks/activity?projectId=${project.id}`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(projectTaskActivityResponse.status, 200);
  assert.equal(
    (await projectTaskActivityResponse.json()).reduce(
      (total, item) => total + item.createdTasks,
      0,
    ),
    1,
  );
  const invalidProjectTaskActivity = await request(
    `/workspaces/${workspace.id}/analytics/tasks/activity?projectId=invalid`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(invalidProjectTaskActivity.status, 404);
  const wrongProjectTaskRead = await request(
    `/workspaces/${workspace.id}/projects/${siblingProject.id}/tasks/${task.id}`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(wrongProjectTaskRead.status, 404);
  const wrongProjectTaskUpdate = await request(
    `/workspaces/${workspace.id}/projects/${siblingProject.id}/tasks/${task.id}`,
    {
      method: "PATCH",
      body: { status: "DONE" },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(wrongProjectTaskUpdate.status, 404);

  const invalidTask = await request(
    `/workspaces/${workspace.id}/projects/${project.id}/tasks`,
    {
      method: "POST",
      body: { title: "   " },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(invalidTask.status, 400);
  const invalidTaskDueDate = await request(
    `/workspaces/${workspace.id}/projects/${project.id}/tasks`,
    {
      method: "POST",
      body: { title: "Invalid task date", dueDate: "2026-02-30" },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(invalidTaskDueDate.status, 400);

  const ownerTasksResponse = await request(
    `/workspaces/${workspace.id}/projects/${project.id}/tasks`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(ownerTasksResponse.status, 200);
  assert.deepEqual(
    (await ownerTasksResponse.json()).map(
      ({ id, projectId, title, status, priority, dueDate }) => ({
        id,
        projectId,
        title,
        status,
        priority,
        dueDate,
      }),
    ),
    [
      {
        id: task.id,
        projectId: project.id,
        title: "Updated project plan",
        status: "DONE",
        priority: "HIGH",
        dueDate: "2026-03-15",
      },
    ],
  );
  const persistedTask = await prisma.task.findUnique({
    where: { id: task.id },
  });
  assert.equal(persistedTask.title, "Updated project plan");
  assert.equal(persistedTask.status, "DONE");
  assert.equal(persistedTask.priority, "HIGH");
  assert.equal(persistedTask.dueDate.toISOString().slice(0, 10), "2026-03-15");
  const finalTaskDetail = await request(taskDetailPath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(finalTaskDetail.status, 200);
  const finalTask = await finalTaskDetail.json();
  assert.equal(finalTask.title, "Updated project plan");
  assert.equal(finalTask.status, "DONE");
  assert.equal(finalTask.priority, "HIGH");
  assert.equal(finalTask.dueDate, "2026-03-15");

  const disposableTaskResponse = await request(
    `/workspaces/${workspace.id}/projects/${project.id}/tasks`,
    {
      body: { title: "Task to delete" },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(disposableTaskResponse.status, 201);
  const disposableTask = await disposableTaskResponse.json();
  assert.equal(disposableTask.dueDate, null);
  const disposableTaskPath = `/workspaces/${workspace.id}/projects/${project.id}/tasks/${disposableTask.id}`;

  const unauthenticatedTaskDelete = await request(disposableTaskPath, {
    method: "DELETE",
  });
  assert.equal(unauthenticatedTaskDelete.status, 401);

  const nonMemberTaskDelete = await request(disposableTaskPath, {
    method: "DELETE",
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberTaskDelete.status, 404);

  const wrongProjectTaskDelete = await request(
    `/workspaces/${workspace.id}/projects/${siblingProject.id}/tasks/${disposableTask.id}`,
    {
      method: "DELETE",
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(wrongProjectTaskDelete.status, 404);

  const nonMemberProjectList = await request(
    `/workspaces/${workspace.id}/projects`,
    { method: "GET", cookie: otherCookie },
  );
  assert.equal(nonMemberProjectList.status, 404);

  const nonMemberProjectRead = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    { method: "GET", cookie: otherCookie },
  );
  assert.equal(nonMemberProjectRead.status, 404);

  const nonMemberTaskList = await request(
    `/workspaces/${workspace.id}/projects/${project.id}/tasks`,
    { method: "GET", cookie: otherCookie },
  );
  assert.equal(nonMemberTaskList.status, 404);
  const nonMemberTaskRead = await request(taskDetailPath, {
    method: "GET",
    cookie: otherCookie,
  });
  assert.equal(nonMemberTaskRead.status, 404);

  const nonMemberTaskCreate = await request(
    `/workspaces/${workspace.id}/projects/${project.id}/tasks`,
    {
      method: "POST",
      body: { title: "Unauthorized task" },
      cookie: otherCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(nonMemberTaskCreate.status, 404);
  const nonMemberTaskUpdate = await request(taskDetailPath, {
    method: "PATCH",
    body: { status: "DONE" },
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberTaskUpdate.status, 404);

  const nonMemberProjectCreate = await request(
    `/workspaces/${workspace.id}/projects`,
    {
      method: "POST",
      body: { name: "Unauthorized project" },
      cookie: otherCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(nonMemberProjectCreate.status, 404);

  const nonMemberProjectUpdate = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    {
      method: "PATCH",
      body: { name: "Unauthorized update" },
      cookie: otherCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(nonMemberProjectUpdate.status, 404);

  const otherWorkspaceResponse = await request("/workspaces", {
    method: "POST",
    body: { name: "Other private workspace" },
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(otherWorkspaceResponse.status, 201);
  const otherWorkspace = await otherWorkspaceResponse.json();
  const otherWorkspaceRecord = await prisma.workspace.findUnique({
    where: { id: otherWorkspace.id },
  });
  assert.ok(otherWorkspaceRecord);
  const emptyAssistantSummary = await request(
    `/workspaces/${otherWorkspace.id}/assistant/summary`,
    { cookie: otherCookie },
  );
  assert.equal(emptyAssistantSummary.status, 200);
  assert.deepEqual(await emptyAssistantSummary.json(), {
    summary: "Ainda não há tarefas neste espaço de trabalho.",
    taskCount: 0,
    suggestions: [],
  });
  const emptyTaskAnalyticsResponse = await request(
    `/workspaces/${otherWorkspace.id}/analytics/tasks`,
    { method: "GET", cookie: otherCookie },
  );
  assert.equal(emptyTaskAnalyticsResponse.status, 200);
  assert.deepEqual(await emptyTaskAnalyticsResponse.json(), {
    totalTasks: 0,
    countsByStatus: { TODO: 0, IN_PROGRESS: 0, DONE: 0 },
    completionRate: 0,
    overdueTasks: 0,
  });
  const emptyTaskActivityResponse = await request(
    `/workspaces/${otherWorkspace.id}/analytics/tasks/activity`,
    { method: "GET", cookie: otherCookie },
  );
  assert.equal(emptyTaskActivityResponse.status, 200);
  const emptyTaskActivity = await emptyTaskActivityResponse.json();
  assert.equal(emptyTaskActivity.length, 12);
  assert.ok(emptyTaskActivity.every(({ createdTasks }) => createdTasks === 0));
  const ownerWorkspaceListAfterOtherCreation = await request("/workspaces", {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.deepEqual(await ownerWorkspaceListAfterOtherCreation.json(), [
    {
      id: workspace.id,
      name: "Private integration workspace",
      createdAt: storedWorkspace.createdAt.toISOString(),
    },
  ]);
  const otherWorkspaceList = await request("/workspaces", {
    method: "GET",
    cookie: otherCookie,
  });
  assert.equal(otherWorkspaceList.status, 200);
  assert.deepEqual(await otherWorkspaceList.json(), [
    {
      id: otherWorkspace.id,
      name: "Other private workspace",
      createdAt: otherWorkspaceRecord.createdAt.toISOString(),
    },
  ]);
  const otherProjectResponse = await request(
    `/workspaces/${otherWorkspace.id}/projects`,
    {
      method: "POST",
      body: { name: "Other user's project" },
      cookie: otherCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(otherProjectResponse.status, 201);
  const otherProject = await otherProjectResponse.json();
  const otherTaskResponse = await request(
    `/workspaces/${otherWorkspace.id}/projects/${otherProject.id}/tasks`,
    {
      method: "POST",
      body: { title: "Other workspace task" },
      cookie: otherCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(otherTaskResponse.status, 201);
  const otherTask = await otherTaskResponse.json();
  const foreignProjectTaskAnalytics = await request(
    `/workspaces/${workspace.id}/analytics/tasks?projectId=${otherProject.id}`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(foreignProjectTaskAnalytics.status, 404);
  const foreignProjectTaskActivity = await request(
    `/workspaces/${workspace.id}/analytics/tasks/activity?projectId=${otherProject.id}`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(foreignProjectTaskActivity.status, 404);
  const isolatedTaskActivityResponse = await request(
    `/workspaces/${workspace.id}/analytics/tasks/activity`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(isolatedTaskActivityResponse.status, 200);
  assert.equal(
    (await isolatedTaskActivityResponse.json()).reduce(
      (total, item) => total + item.createdTasks,
      0,
    ),
    4,
  );
  const isolatedTaskAnalyticsResponse = await request(
    `/workspaces/${workspace.id}/analytics/tasks`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(isolatedTaskAnalyticsResponse.status, 200);
  assert.deepEqual(await isolatedTaskAnalyticsResponse.json(), {
    totalTasks: 4,
    countsByStatus: { TODO: 2, IN_PROGRESS: 1, DONE: 1 },
    completionRate: 25,
    overdueTasks: 1,
  });
  const ownerReadOtherWorkspace = await request(
    `/workspaces/${otherWorkspace.id}/projects`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(ownerReadOtherWorkspace.status, 404);

  const wrongWorkspaceTaskList = await request(
    `/workspaces/${otherWorkspace.id}/projects/${project.id}/tasks`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(wrongWorkspaceTaskList.status, 404);
  const wrongWorkspaceTaskRead = await request(
    `/workspaces/${otherWorkspace.id}/projects/${project.id}/tasks/${task.id}`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(wrongWorkspaceTaskRead.status, 404);
  const wrongWorkspaceTaskUpdate = await request(
    `/workspaces/${otherWorkspace.id}/projects/${project.id}/tasks/${task.id}`,
    {
      method: "PATCH",
      body: { status: "TODO" },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(wrongWorkspaceTaskUpdate.status, 404);

  const wrongWorkspaceTaskDelete = await request(
    `/workspaces/${otherWorkspace.id}/projects/${project.id}/tasks/${disposableTask.id}`,
    {
      method: "DELETE",
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(wrongWorkspaceTaskDelete.status, 404);

  const deleteTaskResponse = await request(disposableTaskPath, {
    method: "DELETE",
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(deleteTaskResponse.status, 204);
  assert.equal(
    await prisma.task.findUnique({ where: { id: disposableTask.id } }),
    null,
  );
  const deletedTaskRead = await request(disposableTaskPath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(deletedTaskRead.status, 404);
  const deletedTaskList = await request(
    `/workspaces/${workspace.id}/projects/${project.id}/tasks`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.deepEqual(
    (await deletedTaskList.json()).map(({ id }) => id),
    [task.id],
  );
  const repeatedTaskDelete = await request(disposableTaskPath, {
    method: "DELETE",
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(repeatedTaskDelete.status, 404);

  const ownerReadOtherTasks = await request(
    `/workspaces/${otherWorkspace.id}/projects/${otherProject.id}/tasks`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(ownerReadOtherTasks.status, 404);

  const wrongWorkspaceRead = await request(
    `/workspaces/${otherWorkspace.id}/projects/${project.id}`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(wrongWorkspaceRead.status, 404);

  const wrongWorkspaceUpdate = await request(
    `/workspaces/${otherWorkspace.id}/projects/${project.id}`,
    {
      method: "PATCH",
      body: { name: "Moved project" },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(wrongWorkspaceUpdate.status, 404);

  const unauthenticatedProjectDelete = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    {
      method: "DELETE",
      origin: "http://localhost:3000",
    },
  );
  assert.equal(unauthenticatedProjectDelete.status, 401);

  const nonMemberProjectDelete = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    {
      method: "DELETE",
      cookie: otherCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(nonMemberProjectDelete.status, 404);

  const wrongWorkspaceDelete = await request(
    `/workspaces/${otherWorkspace.id}/projects/${project.id}`,
    {
      method: "DELETE",
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(wrongWorkspaceDelete.status, 404);

  const deleteProjectResponse = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    {
      method: "DELETE",
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(deleteProjectResponse.status, 204);
  assert.equal(await prisma.task.findUnique({ where: { id: task.id } }), null);

  const projectsAfterDelete = await request(
    `/workspaces/${workspace.id}/projects`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.deepEqual(
    (await projectsAfterDelete.json()).map(({ id, name }) => ({ id, name })),
    [{ id: siblingProject.id, name: "Second project" }],
  );

  const deletedProjectRead = await request(
    `/workspaces/${workspace.id}/projects/${project.id}`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(deletedProjectRead.status, 404);

  const cascadeTable = await prisma.customTable.create({
    data: { workspaceId: workspace.id, name: "Temporary" },
  });
  const cascadeColumn = await prisma.tableColumn.create({
    data: { tableId: cascadeTable.id, name: "Temporary", type: "TEXT" },
  });
  const cascadeRow = await prisma.tableRow.create({
    data: { tableId: cascadeTable.id, values: { [cascadeColumn.id]: "value" } },
  });
  const cascadeTablePath = `/workspaces/${workspace.id}/tables/${cascadeTable.id}`;
  assert.equal(
    (
      await request(cascadeTablePath, {
        method: "DELETE",
        origin: "http://localhost:3000",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request(cascadeTablePath, {
        method: "DELETE",
        cookie: sessionCookie,
        origin: "https://example.test",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(cascadeTablePath, {
        method: "DELETE",
        cookie: otherCookie,
        origin: "http://localhost:3000",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request(
        `/workspaces/${otherWorkspace.id}/tables/${cascadeTable.id}`,
        {
          method: "DELETE",
          cookie: otherCookie,
          origin: "http://localhost:3000",
        },
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await request(cascadeTablePath, {
        method: "DELETE",
        cookie: sessionCookie,
        origin: "http://localhost:3000",
      })
    ).status,
    204,
  );
  assert.equal(
    (
      await request(cascadeTablePath, {
        method: "DELETE",
        cookie: sessionCookie,
        origin: "http://localhost:3000",
      })
    ).status,
    404,
  );
  assert.equal(
    await prisma.tableColumn.findUnique({ where: { id: cascadeColumn.id } }),
    null,
  );
  assert.equal(
    await prisma.tableRow.findUnique({ where: { id: cascadeRow.id } }),
    null,
  );
  assert.equal(
    await prisma.customTable.findUnique({ where: { id: cascadeTable.id } }),
    null,
  );

  const agentProposalTasks = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      prisma.task.create({
        data: {
          projectId: siblingProject.id,
          title: `Agent proposal fixture ${index + 1}`,
          ...(index === 3
            ? { dueDate: new Date("2027-03-31T00:00:00.000Z") }
            : {}),
        },
      }),
    ),
  );
  const agentRunsPath = `/workspaces/${workspace.id}/agent-runs`;
  const agentActions = [
    {
      actionType: "TASK_STATUS_UPDATE",
      taskId: agentProposalTasks[0].id,
      status: "IN_PROGRESS",
    },
    {
      actionType: "TASK_PRIORITY_UPDATE",
      taskId: agentProposalTasks[1].id,
      priority: "HIGH",
    },
    {
      actionType: "TASK_DUE_DATE_SET",
      taskId: agentProposalTasks[2].id,
      dueDate: "2027-02-28",
    },
    {
      actionType: "TASK_DUE_DATE_CLEAR",
      taskId: agentProposalTasks[3].id,
    },
  ];
  const unauthenticatedAgentProposal = await request(agentRunsPath, {
    body: { actions: agentActions },
    origin: "http://localhost:3000",
  });
  assert.equal(unauthenticatedAgentProposal.status, 401);
  const unauthenticatedAgentProposalRead = await request(
    `${agentRunsPath}/00000000-0000-4000-8000-000000000099`,
    { method: "GET" },
  );
  assert.equal(unauthenticatedAgentProposalRead.status, 401);

  const agentRunCountBeforeInvalidRequests = await prisma.agentRun.count({
    where: { workspaceId: workspace.id },
  });
  const agentEventCountBeforeInvalidRequests =
    await prisma.agentAuditEvent.count({
      where: { workspaceId: workspace.id },
    });
  const wrongOriginAgentProposal = await request(agentRunsPath, {
    body: { actions: agentActions },
    cookie: ownerCookie,
    origin: "https://untrusted.example",
  });
  assert.equal(wrongOriginAgentProposal.status, 403);
  const emptyAgentProposal = await request(agentRunsPath, {
    body: { actions: [] },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(emptyAgentProposal.status, 400);
  const unexpectedAgentProposalField = await request(agentRunsPath, {
    body: {
      actions: agentActions,
      initiatorUserId: "00000000-0000-4000-8000-000000000002",
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(unexpectedAgentProposalField.status, 400);
  const unexpectedAgentActionField = await request(agentRunsPath, {
    body: {
      actions: [{ ...agentActions[0], reason: "Unrestricted proposal text." }],
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(unexpectedAgentActionField.status, 400);
  const oversizedAgentProposal = await request(agentRunsPath, {
    body: { actions: Array.from({ length: 21 }, () => agentActions[0]) },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(oversizedAgentProposal.status, 400);
  const invalidAgentProposalDate = await request(agentRunsPath, {
    body: {
      actions: [
        {
          actionType: "TASK_DUE_DATE_SET",
          taskId: agentProposalTasks[0].id,
          dueDate: "2027-02-29",
        },
      ],
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidAgentProposalDate.status, 400);
  const foreignTaskAgentProposal = await request(agentRunsPath, {
    body: {
      actions: [
        {
          actionType: "TASK_STATUS_UPDATE",
          taskId: otherTask.id,
          status: "DONE",
        },
      ],
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(foreignTaskAgentProposal.status, 404);
  const nonMemberAgentProposal = await request(agentRunsPath, {
    body: { actions: agentActions },
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberAgentProposal.status, 404);
  assert.equal(
    await prisma.agentRun.count({ where: { workspaceId: workspace.id } }),
    agentRunCountBeforeInvalidRequests,
  );
  assert.equal(
    await prisma.agentAuditEvent.count({
      where: { workspaceId: workspace.id },
    }),
    agentEventCountBeforeInvalidRequests,
  );

  const proposalCreatedAt = Date.now();
  const agentProposalResponse = await request(agentRunsPath, {
    body: { actions: agentActions },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(agentProposalResponse.status, 201);
  const agentProposal = await agentProposalResponse.json();
  assert.deepEqual(Object.keys(agentProposal).sort(), [
    "actions",
    "createdAt",
    "expiresAt",
    "id",
    "proposalVersion",
    "state",
    "workspaceId",
  ]);
  assert.equal(agentProposal.workspaceId, workspace.id);
  assert.equal(agentProposal.state, "PENDING_APPROVAL");
  assert.equal(agentProposal.proposalVersion, 1);
  assert.equal(
    new Date(agentProposal.expiresAt).getTime() -
      new Date(agentProposal.createdAt).getTime(),
    15 * 60 * 1000,
  );
  assert.ok(new Date(agentProposal.createdAt).getTime() >= proposalCreatedAt);
  assert.deepEqual(agentProposal.actions, [
    {
      position: 0,
      actionType: "TASK_STATUS_UPDATE",
      taskId: agentProposalTasks[0].id,
      status: "IN_PROGRESS",
    },
    {
      position: 1,
      actionType: "TASK_PRIORITY_UPDATE",
      taskId: agentProposalTasks[1].id,
      priority: "HIGH",
    },
    {
      position: 2,
      actionType: "TASK_DUE_DATE_SET",
      taskId: agentProposalTasks[2].id,
      dueDate: "2027-02-28",
    },
    {
      position: 3,
      actionType: "TASK_DUE_DATE_CLEAR",
      taskId: agentProposalTasks[3].id,
    },
  ]);
  assert.equal(
    JSON.stringify(agentProposal).includes("Agent proposal fixture"),
    false,
  );

  const storedAgentProposal = await prisma.agentRun.findUnique({
    where: { id: agentProposal.id },
    include: { actions: { orderBy: { position: "asc" } }, auditEvents: true },
  });
  assert.ok(storedAgentProposal);
  assert.equal(storedAgentProposal.initiatorUserId, responseUser.id);
  assert.equal(storedAgentProposal.actions.length, agentActions.length);
  assert.equal(storedAgentProposal.auditEvents.length, 1);
  assert.equal(storedAgentProposal.auditEvents[0].actorUserId, responseUser.id);
  assert.equal(storedAgentProposal.auditEvents[0].actorType, "USER");
  assert.equal(
    storedAgentProposal.auditEvents[0].eventType,
    "PROPOSAL_CREATED",
  );
  assert.equal(storedAgentProposal.auditEvents[0].outcomeCode, "ACCEPTED");

  const proposalReadPath = `${agentRunsPath}/${agentProposal.id}`;
  const memberRead = await request(proposalReadPath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(memberRead.status, 200);
  assert.deepEqual(await memberRead.json(), agentProposal);
  const repeatedMemberRead = await request(proposalReadPath, {
    method: "GET",
    cookie: ownerCookie,
  });
  assert.equal(repeatedMemberRead.status, 200);
  assert.equal(
    (await repeatedMemberRead.json()).expiresAt,
    agentProposal.expiresAt,
  );

  const nonMemberProposalRead = await request(proposalReadPath, {
    method: "GET",
    cookie: otherCookie,
  });
  assert.equal(nonMemberProposalRead.status, 404);
  const wrongWorkspaceProposalRead = await request(
    `/workspaces/${otherWorkspace.id}/agent-runs/${agentProposal.id}`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(wrongWorkspaceProposalRead.status, 404);
  const unknownAgentProposalRead = await request(
    `${agentRunsPath}/00000000-0000-4000-8000-000000000099`,
    { method: "GET", cookie: ownerCookie },
  );
  assert.equal(unknownAgentProposalRead.status, 404);

  const decisionBody = { proposalVersion: agentProposal.proposalVersion };
  const approvePath = `${proposalReadPath}/approve`;
  const unauthenticatedAgentApproval = await request(approvePath, {
    body: decisionBody,
    origin: "http://localhost:3000",
  });
  assert.equal(unauthenticatedAgentApproval.status, 401);
  const invalidAgentDecision = await request(approvePath, {
    body: { proposalVersion: 0 },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(invalidAgentDecision.status, 400);
  const oversizedAgentDecisionVersion = await request(approvePath, {
    body: { proposalVersion: 2_147_483_648 },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(oversizedAgentDecisionVersion.status, 400);
  const unexpectedAgentDecisionField = await request(approvePath, {
    body: {
      ...decisionBody,
      actorUserId: "00000000-0000-4000-8000-000000000002",
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(unexpectedAgentDecisionField.status, 400);
  const clientSuppliedAgentActions = await request(approvePath, {
    body: {
      ...decisionBody,
      actions: [
        {
          actionType: "TASK_STATUS_UPDATE",
          taskId: otherTask.id,
          status: "DONE",
        },
      ],
    },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(clientSuppliedAgentActions.status, 400);
  const nonMemberAgentDecision = await request(approvePath, {
    body: decisionBody,
    cookie: otherCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(nonMemberAgentDecision.status, 404);
  const wrongWorkspaceAgentDecision = await request(
    `/workspaces/${otherWorkspace.id}/agent-runs/${agentProposal.id}/approve`,
    {
      body: decisionBody,
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(wrongWorkspaceAgentDecision.status, 404);
  const staleAgentDecision = await request(approvePath, {
    body: { proposalVersion: agentProposal.proposalVersion + 1 },
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(staleAgentDecision.status, 409);
  assert.equal(
    await prisma.agentAuditEvent.count({
      where: { agentRunId: agentProposal.id },
    }),
    1,
  );

  const approvedAgentProposal = await request(approvePath, {
    body: decisionBody,
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(approvedAgentProposal.status, 200);
  assert.equal((await approvedAgentProposal.json()).state, "APPLIED");
  const approvedAgentRun = await prisma.agentRun.findUnique({
    where: { id: agentProposal.id },
    include: { auditEvents: { orderBy: { occurredAt: "asc" } } },
  });
  assert.ok(approvedAgentRun);
  assert.equal(approvedAgentRun.state, "APPLIED");
  assert.equal(approvedAgentRun.auditEvents.length, 7);
  assert.equal(
    approvedAgentRun.auditEvents.filter(
      ({ eventType }) => eventType === "APPROVAL_GRANTED",
    ).length,
    1,
  );
  assert.equal(
    approvedAgentRun.auditEvents.filter(
      ({ eventType }) => eventType === "EXECUTION_STARTED",
    ).length,
    1,
  );
  const appliedActionAudits = approvedAgentRun.auditEvents
    .filter(({ eventType }) => eventType === "ACTION_APPLIED")
    .map(({ actorUserId, actionType, resourceId, outcomeCode }) => ({
      actorUserId,
      actionType,
      resourceId,
      outcomeCode,
    }))
    .sort((left, right) => left.actionType.localeCompare(right.actionType));
  assert.deepEqual(
    appliedActionAudits,
    agentActions
      .map((action) => ({
        actorUserId: responseUser.id,
        actionType: action.actionType,
        resourceId: action.taskId,
        outcomeCode: "APPLIED",
      }))
      .sort((left, right) => left.actionType.localeCompare(right.actionType)),
  );
  const appliedTasks = await prisma.task.findMany({
    where: { id: { in: agentProposalTasks.map(({ id }) => id) } },
    select: { id: true, status: true, priority: true, dueDate: true },
  });
  const appliedTasksById = new Map(appliedTasks.map((task) => [task.id, task]));
  assert.deepEqual(
    {
      status: appliedTasksById.get(agentProposalTasks[0].id)?.status,
      priority: appliedTasksById.get(agentProposalTasks[0].id)?.priority,
    },
    { status: "IN_PROGRESS", priority: "MEDIUM" },
  );
  assert.deepEqual(
    {
      status: appliedTasksById.get(agentProposalTasks[1].id)?.status,
      priority: appliedTasksById.get(agentProposalTasks[1].id)?.priority,
    },
    { status: "TODO", priority: "HIGH" },
  );
  assert.equal(
    appliedTasksById.get(agentProposalTasks[2].id)?.dueDate?.toISOString(),
    "2027-02-28T00:00:00.000Z",
  );
  assert.equal(appliedTasksById.get(agentProposalTasks[2].id)?.status, "TODO");
  assert.equal(appliedTasksById.get(agentProposalTasks[3].id)?.dueDate, null);
  assert.equal(
    appliedTasksById.get(agentProposalTasks[3].id)?.priority,
    "MEDIUM",
  );
  const repeatedAgentApproval = await request(approvePath, {
    body: decisionBody,
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(repeatedAgentApproval.status, 409);
  assert.equal(
    await prisma.agentAuditEvent.count({
      where: { agentRunId: agentProposal.id },
    }),
    7,
  );

  const createAgentProposal = async (actions = agentActions) => {
    const response = await request(agentRunsPath, {
      body: { actions },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    });
    assert.equal(response.status, 201);
    return response.json();
  };
  const rejectedAgentProposal = await createAgentProposal();
  const rejectedAgentResponse = await request(
    `${agentRunsPath}/${rejectedAgentProposal.id}/reject`,
    {
      body: { proposalVersion: rejectedAgentProposal.proposalVersion },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(rejectedAgentResponse.status, 200);
  assert.equal((await rejectedAgentResponse.json()).state, "REJECTED");
  const rejectedAgentRun = await prisma.agentRun.findUnique({
    where: { id: rejectedAgentProposal.id },
    include: { auditEvents: { orderBy: { occurredAt: "asc" } } },
  });
  assert.ok(rejectedAgentRun);
  assert.equal(rejectedAgentRun.auditEvents.length, 2);
  assert.equal(rejectedAgentRun.auditEvents[1].eventType, "APPROVAL_REJECTED");
  assert.equal(rejectedAgentRun.auditEvents[1].outcomeCode, "REJECTED");
  assert.equal(rejectedAgentRun.auditEvents[1].actorUserId, responseUser.id);
  assert.equal(rejectedAgentRun.state, "REJECTED");
  assert.equal(
    rejectedAgentRun.auditEvents.filter(
      ({ eventType }) =>
        eventType === "EXECUTION_STARTED" || eventType === "ACTION_APPLIED",
    ).length,
    0,
  );

  const expiredAgentProposal = await createAgentProposal();
  await prisma.agentRun.update({
    where: { id: expiredAgentProposal.id },
    data: { expiresAt: new Date(Date.now() - 60 * 1000) },
  });
  const staleExpiredAgentDecision = await request(
    `${agentRunsPath}/${expiredAgentProposal.id}/approve`,
    {
      body: { proposalVersion: expiredAgentProposal.proposalVersion + 1 },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(staleExpiredAgentDecision.status, 409);
  const pendingExpiredAgentRun = await prisma.agentRun.findUnique({
    where: { id: expiredAgentProposal.id },
    include: { auditEvents: true },
  });
  assert.ok(pendingExpiredAgentRun);
  assert.equal(pendingExpiredAgentRun.state, "PENDING_APPROVAL");
  assert.equal(pendingExpiredAgentRun.auditEvents.length, 1);
  const expiredAgentDecision = await request(
    `${agentRunsPath}/${expiredAgentProposal.id}/approve`,
    {
      body: { proposalVersion: expiredAgentProposal.proposalVersion },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(expiredAgentDecision.status, 409);
  const expiredAgentRun = await prisma.agentRun.findUnique({
    where: { id: expiredAgentProposal.id },
    include: { auditEvents: { orderBy: { occurredAt: "asc" } } },
  });
  assert.ok(expiredAgentRun);
  assert.equal(expiredAgentRun.state, "EXPIRED");
  assert.equal(expiredAgentRun.auditEvents.length, 2);
  assert.equal(expiredAgentRun.auditEvents[1].eventType, "APPROVAL_EXPIRED");
  assert.equal(expiredAgentRun.auditEvents[1].outcomeCode, "EXPIRED");
  assert.equal(expiredAgentRun.auditEvents[1].actorType, "SYSTEM");
  const repeatedExpiredAgentDecision = await request(
    `${agentRunsPath}/${expiredAgentProposal.id}/reject`,
    {
      body: { proposalVersion: expiredAgentProposal.proposalVersion },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(repeatedExpiredAgentDecision.status, 409);
  assert.equal(
    await prisma.agentAuditEvent.count({
      where: { agentRunId: expiredAgentProposal.id },
    }),
    2,
  );

  const concurrentAgentProposal = await createAgentProposal();
  const concurrentDecisionBody = {
    proposalVersion: concurrentAgentProposal.proposalVersion,
  };
  const [concurrentApproval, concurrentRejection] = await Promise.all([
    request(`${agentRunsPath}/${concurrentAgentProposal.id}/approve`, {
      body: concurrentDecisionBody,
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    }),
    request(`${agentRunsPath}/${concurrentAgentProposal.id}/reject`, {
      body: concurrentDecisionBody,
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    }),
  ]);
  assert.deepEqual(
    [concurrentApproval.status, concurrentRejection.status].sort(),
    [200, 409],
  );
  const concurrentAgentRun = await prisma.agentRun.findUnique({
    where: { id: concurrentAgentProposal.id },
    include: { auditEvents: true },
  });
  assert.ok(concurrentAgentRun);
  assert.ok(["APPLIED", "REJECTED"].includes(concurrentAgentRun.state));
  assert.equal(
    concurrentAgentRun.auditEvents.filter(
      ({ eventType }) =>
        eventType === "APPROVAL_GRANTED" || eventType === "APPROVAL_REJECTED",
    ).length,
    1,
  );
  assert.equal(
    concurrentAgentRun.auditEvents.filter(
      ({ eventType }) => eventType === "ACTION_APPLIED",
    ).length,
    concurrentAgentRun.state === "APPLIED" ? agentActions.length : 0,
  );

  const approvedTask = await prisma.task.findUnique({
    where: { id: agentProposalTasks[0].id },
    select: { status: true, priority: true },
  });
  assert.deepEqual(approvedTask, { status: "IN_PROGRESS", priority: "MEDIUM" });

  const orderedAgentTask = await prisma.task.create({
    data: {
      projectId: siblingProject.id,
      title: "Ordered agent action fixture",
    },
  });
  const orderedAgentProposal = await createAgentProposal([
    {
      actionType: "TASK_STATUS_UPDATE",
      taskId: orderedAgentTask.id,
      status: "DONE",
    },
    {
      actionType: "TASK_PRIORITY_UPDATE",
      taskId: orderedAgentTask.id,
      priority: "HIGH",
    },
    {
      actionType: "TASK_STATUS_UPDATE",
      taskId: orderedAgentTask.id,
      status: "IN_PROGRESS",
    },
  ]);
  const orderedAgentDecision = await request(
    `${agentRunsPath}/${orderedAgentProposal.id}/approve`,
    {
      body: { proposalVersion: orderedAgentProposal.proposalVersion },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(orderedAgentDecision.status, 200);
  assert.equal((await orderedAgentDecision.json()).state, "APPLIED");
  const orderedAgentTaskAfter = await prisma.task.findUnique({
    where: { id: orderedAgentTask.id },
    select: { status: true, priority: true, dueDate: true },
  });
  assert.deepEqual(orderedAgentTaskAfter, {
    status: "IN_PROGRESS",
    priority: "HIGH",
    dueDate: null,
  });
  assert.equal(
    await prisma.agentAuditEvent.count({
      where: {
        agentRunId: orderedAgentProposal.id,
        eventType: "ACTION_APPLIED",
      },
    }),
    3,
  );

  const failedAgentTasks = await Promise.all([
    prisma.task.create({
      data: {
        projectId: siblingProject.id,
        title: "Atomic agent action fixture one",
      },
    }),
    prisma.task.create({
      data: {
        projectId: siblingProject.id,
        title: "Atomic agent action fixture two",
      },
    }),
  ]);
  const failedAgentProposal = await createAgentProposal([
    {
      actionType: "TASK_STATUS_UPDATE",
      taskId: failedAgentTasks[0].id,
      status: "DONE",
    },
    {
      actionType: "TASK_PRIORITY_UPDATE",
      taskId: failedAgentTasks[1].id,
      priority: "HIGH",
    },
  ]);
  await prisma.task.delete({ where: { id: failedAgentTasks[1].id } });
  const failedAgentDecision = await request(
    `${agentRunsPath}/${failedAgentProposal.id}/approve`,
    {
      body: { proposalVersion: failedAgentProposal.proposalVersion },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(failedAgentDecision.status, 409);
  assert.equal(
    (await failedAgentDecision.json()).message,
    "Agent proposal could not be applied.",
  );
  const unchangedAfterFailedExecution = await prisma.task.findUnique({
    where: { id: failedAgentTasks[0].id },
    select: { status: true, priority: true },
  });
  assert.deepEqual(unchangedAfterFailedExecution, {
    status: "TODO",
    priority: "MEDIUM",
  });
  const failedAgentRun = await prisma.agentRun.findUnique({
    where: { id: failedAgentProposal.id },
    include: { auditEvents: true },
  });
  assert.ok(failedAgentRun);
  assert.equal(failedAgentRun.state, "FAILED");
  assert.equal(
    failedAgentRun.auditEvents.filter(
      ({ eventType }) => eventType === "ACTION_APPLIED",
    ).length,
    0,
  );
  const failedActionAudit = failedAgentRun.auditEvents.find(
    ({ eventType }) => eventType === "ACTION_FAILED",
  );
  assert.ok(failedActionAudit);
  assert.equal(failedActionAudit.actionType, "TASK_PRIORITY_UPDATE");
  assert.equal(failedActionAudit.resourceId, failedAgentTasks[1].id);
  assert.equal(failedActionAudit.outcomeCode, "VALIDATION_FAILED");
  assert.equal(failedActionAudit.actorUserId, responseUser.id);
  const replayFailedExecution = await request(
    `${agentRunsPath}/${failedAgentProposal.id}/approve`,
    {
      body: { proposalVersion: failedAgentProposal.proposalVersion },
      cookie: ownerCookie,
      origin: "http://localhost:3000",
    },
  );
  assert.equal(replayFailedExecution.status, 409);
  assert.equal(
    await prisma.agentAuditEvent.count({
      where: { agentRunId: failedAgentProposal.id },
    }),
    4,
  );

  await prisma.agentRun.delete({ where: { id: agentProposal.id } });
  await prisma.agentRun.delete({ where: { id: rejectedAgentProposal.id } });
  await prisma.agentRun.delete({ where: { id: expiredAgentProposal.id } });
  await prisma.agentRun.delete({ where: { id: concurrentAgentProposal.id } });
  await prisma.agentRun.delete({ where: { id: orderedAgentProposal.id } });
  await prisma.agentRun.delete({ where: { id: failedAgentProposal.id } });
  await prisma.task.deleteMany({
    where: {
      id: {
        in: [
          ...agentProposalTasks.map(({ id }) => id),
          orderedAgentTask.id,
          failedAgentTasks[0].id,
        ],
      },
    },
  });

  const agentOwner = await prisma.user.create({
    data: {
      email: `agent-owner-${randomUUID()}@example.com`,
      passwordHash: "database-fixture-hash",
    },
  });
  const agentWorkspace = await prisma.workspace.create({
    data: { name: "Agent storage fixture" },
  });
  const agentRun = await prisma.agentRun.create({
    data: {
      workspaceId: agentWorkspace.id,
      initiatorUserId: agentOwner.id,
      state: "PENDING_APPROVAL",
      proposalVersion: 1,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      actions: {
        create: [
          {
            position: 0,
            actionType: "TASK_STATUS_UPDATE",
            resourceId: randomUUID(),
            taskStatus: "IN_PROGRESS",
          },
        ],
      },
    },
    include: { actions: true },
  });
  assert.equal(agentRun.actions.length, 1);
  assert.equal(agentRun.actions[0].taskStatus, "IN_PROGRESS");

  const agentProposalEvent = await prisma.agentAuditEvent.create({
    data: {
      workspaceId: agentWorkspace.id,
      agentRunId: agentRun.id,
      proposalVersion: agentRun.proposalVersion,
      actorType: "USER",
      actorUserId: agentOwner.id,
      eventType: "PROPOSAL_CREATED",
      outcomeCode: "ACCEPTED",
    },
  });

  const otherAgentWorkspace = await prisma.workspace.create({
    data: { name: "Other agent storage fixture" },
  });
  await assert.rejects(
    prisma.agentAuditEvent.create({
      data: {
        workspaceId: otherAgentWorkspace.id,
        agentRunId: agentRun.id,
        proposalVersion: agentRun.proposalVersion,
        actorType: "SYSTEM",
        eventType: "EXECUTION_STARTED",
        outcomeCode: "ACCEPTED",
      },
    }),
    (error) => error.code === "P2003",
  );
  await assert.rejects(
    prisma.agentAuditEvent.create({
      data: {
        workspaceId: agentWorkspace.id,
        agentRunId: agentRun.id,
        proposalVersion: agentRun.proposalVersion,
        actorType: "USER",
        eventType: "PROPOSAL_CREATED",
        outcomeCode: "ACCEPTED",
      },
    }),
    (error) =>
      error.code === "P2039" &&
      error.message.includes("agent_audit_events_actor_shape_check"),
  );
  await assert.rejects(
    prisma.agentAuditEvent.create({
      data: {
        workspaceId: agentWorkspace.id,
        agentRunId: agentRun.id,
        proposalVersion: agentRun.proposalVersion,
        actorType: "SYSTEM",
        eventType: "ACTION_APPLIED",
        actionType: "TASK_STATUS_UPDATE",
        resourceType: "TASK",
        outcomeCode: "APPLIED",
      },
    }),
    (error) =>
      error.code === "P2039" &&
      error.message.includes("agent_audit_events_resource_shape_check"),
  );

  await assert.rejects(
    prisma.agentRunAction.create({
      data: {
        workspaceId: agentWorkspace.id,
        agentRunId: agentRun.id,
        position: 20,
        actionType: "TASK_STATUS_UPDATE",
        resourceId: randomUUID(),
        taskStatus: "DONE",
      },
    }),
    (error) =>
      error.code === "P2039" &&
      error.message.includes("agent_run_actions_position_bounded_check"),
  );
  await assert.rejects(
    prisma.agentRunAction.create({
      data: {
        workspaceId: agentWorkspace.id,
        agentRunId: agentRun.id,
        position: 1,
        actionType: "TASK_STATUS_UPDATE",
        resourceId: randomUUID(),
        taskPriority: "HIGH",
      },
    }),
    (error) =>
      error.code === "P2039" &&
      error.message.includes("agent_run_actions_shape_check"),
  );

  await prisma.user.delete({ where: { id: agentOwner.id } });
  assert.equal(
    await prisma.agentRun.findUnique({ where: { id: agentRun.id } }),
    null,
  );
  assert.equal(
    await prisma.agentRunAction.findUnique({
      where: { id: agentRun.actions[0].id },
    }),
    null,
  );
  assert.equal(
    await prisma.agentAuditEvent.findUnique({
      where: { id: agentProposalEvent.id },
    }),
    null,
  );
  await prisma.workspace.delete({ where: { id: agentWorkspace.id } });
  await prisma.workspace.delete({ where: { id: otherAgentWorkspace.id } });

  const workspaceCascadeUser = await prisma.user.create({
    data: {
      email: `agent-cascade-${randomUUID()}@example.com`,
      passwordHash: "database-fixture-hash",
    },
  });
  const workspaceCascade = await prisma.workspace.create({
    data: { name: "Agent workspace cascade fixture" },
  });
  const workspaceCascadeRun = await prisma.agentRun.create({
    data: {
      workspaceId: workspaceCascade.id,
      initiatorUserId: workspaceCascadeUser.id,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      actions: {
        create: [
          {
            position: 0,
            actionType: "TASK_DUE_DATE_CLEAR",
            resourceId: randomUUID(),
          },
        ],
      },
    },
    include: { actions: true },
  });
  const workspaceCascadeEvent = await prisma.agentAuditEvent.create({
    data: {
      workspaceId: workspaceCascade.id,
      agentRunId: workspaceCascadeRun.id,
      proposalVersion: workspaceCascadeRun.proposalVersion,
      actorType: "SYSTEM",
      eventType: "RUN_CANCELLED",
      outcomeCode: "CANCELLED",
    },
  });
  await prisma.workspace.delete({ where: { id: workspaceCascade.id } });
  assert.equal(
    await prisma.agentRun.findUnique({ where: { id: workspaceCascadeRun.id } }),
    null,
  );
  assert.equal(
    await prisma.agentRunAction.findUnique({
      where: { id: workspaceCascadeRun.actions[0].id },
    }),
    null,
  );
  assert.equal(
    await prisma.agentAuditEvent.findUnique({
      where: { id: workspaceCascadeEvent.id },
    }),
    null,
  );
  await prisma.user.delete({ where: { id: workspaceCascadeUser.id } });

  const logout = await request("/auth/logout", {
    method: "POST",
    cookie: ownerCookie,
    origin: "http://localhost:3000",
  });
  assert.equal(logout.status, 204);
  assert.ok(logout.headers.get("set-cookie")?.startsWith(`${cookieName}=`));
  assert.equal(await prisma.session.findUnique({ where: { tokenHash } }), null);

  const revokedSession = await sessionRequest(sessionCookie);
  assert.equal(revokedSession.status, 401);
});
