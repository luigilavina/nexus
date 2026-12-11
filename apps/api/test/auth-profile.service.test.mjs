import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException } from "@nestjs/common";
import { AuthService } from "../dist/auth/auth.service.js";

function createService() {
  const updates = [];
  const prisma = {
    client: {
      user: {
        update: async (query) => {
          updates.push(query);
          return {
            id: query.where.id,
            email: "profile@example.test",
            displayName: query.data.displayName,
          };
        },
      },
    },
  };

  return { service: new AuthService(prisma), updates };
}

test("profile updates trim the name and select only the authenticated user", async () => {
  const { service, updates } = createService();
  const result = await service.updateProfile("user-123", {
    displayName: "  Ada Lovelace  ",
  });

  assert.deepEqual(result, {
    id: "user-123",
    email: "profile@example.test",
    displayName: "Ada Lovelace",
  });
  assert.deepEqual(updates, [
    {
      where: { id: "user-123" },
      data: { displayName: "Ada Lovelace" },
      select: { id: true, email: true, displayName: true },
    },
  ]);
});

test("profile updates can clear the optional display name", async () => {
  const { service } = createService();
  const result = await service.updateProfile("user-123", { displayName: null });

  assert.equal(result.displayName, null);
});

test("profile updates reject empty, oversized, controlled, and extra input", async () => {
  const { service, updates } = createService();
  const invalidInputs = [
    undefined,
    null,
    [],
    {},
    { displayName: "   " },
    { displayName: "x".repeat(81) },
    { displayName: "name\u0085value" },
    { displayName: 42 },
    { displayName: "Ada", userId: "another-user" },
  ];

  for (const input of invalidInputs) {
    await assert.rejects(
      service.updateProfile("user-123", input),
      BadRequestException,
    );
  }

  assert.deepEqual(updates, []);
});
