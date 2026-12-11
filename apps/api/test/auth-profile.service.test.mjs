import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { AuthService } from "../dist/auth/auth.service.js";
import { MAX_PROFILE_PHOTO_BYTES } from "../dist/auth/profile-photo.js";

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

function createPhotoService() {
  const calls = [];
  let storedPhoto;
  const prisma = {
    client: {
      profilePhoto: {
        upsert: async (query) => {
          calls.push({ operation: "upsert", query });
          storedPhoto = {
            imageData: Buffer.from(query.create.imageData),
            mediaType: query.create.mediaType,
          };
        },
        findUnique: async (query) => {
          calls.push({ operation: "findUnique", query });
          return storedPhoto;
        },
        deleteMany: async (query) => {
          calls.push({ operation: "deleteMany", query });
          storedPhoto = undefined;
        },
      },
    },
  };

  return { service: new AuthService(prisma), calls };
}

const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);
const prismaPngBytes = Uint8Array.from(pngBytes);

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

test("profile photos are stored and read only by the authenticated user id", async () => {
  const { service, calls } = createPhotoService();
  await service.replaceProfilePhoto("user-123", {
    buffer: pngBytes,
    mimetype: "image/png",
  });

  assert.deepEqual(calls[0], {
    operation: "upsert",
    query: {
      where: { userId: "user-123" },
      create: {
        userId: "user-123",
        imageData: prismaPngBytes,
        mediaType: "image/png",
      },
      update: { imageData: prismaPngBytes, mediaType: "image/png" },
    },
  });

  const photo = await service.getProfilePhoto("user-123");
  assert.deepEqual(photo, { imageData: pngBytes, mediaType: "image/png" });
  assert.deepEqual(calls[1], {
    operation: "findUnique",
    query: {
      where: { userId: "user-123" },
      select: { imageData: true, mediaType: true },
    },
  });
});

test("profile photo validation rejects unsupported, mismatched, and oversized data", async () => {
  const { service, calls } = createPhotoService();
  const invalidFiles = [
    undefined,
    { buffer: pngBytes, mimetype: "image/svg+xml" },
    { buffer: pngBytes, mimetype: "image/jpeg" },
    {
      buffer: Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        Buffer.alloc(MAX_PROFILE_PHOTO_BYTES),
      ]),
      mimetype: "image/png",
    },
  ];

  for (const file of invalidFiles) {
    await assert.rejects(
      service.replaceProfilePhoto("user-123", file),
      BadRequestException,
    );
  }

  assert.deepEqual(calls, []);
});

test("profile photos accept each allowed media type and can be replaced", async () => {
  const { service } = createPhotoService();
  const fixtures = [
    {
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0x01]),
      mimetype: "image/jpeg",
    },
    { buffer: pngBytes, mimetype: "image/png" },
    { buffer: Buffer.from("RIFF0000WEBP", "ascii"), mimetype: "image/webp" },
  ];

  for (const fixture of fixtures) {
    await service.replaceProfilePhoto("user-123", fixture);
    const saved = await service.getProfilePhoto("user-123");
    assert.equal(saved.mediaType, fixture.mimetype);
    assert.deepEqual(saved.imageData, fixture.buffer);
  }
});

test("profile photos can be deleted and missing photos are not exposed", async () => {
  const { service, calls } = createPhotoService();
  await assert.rejects(service.getProfilePhoto("user-123"), NotFoundException);
  await service.replaceProfilePhoto("user-123", {
    buffer: pngBytes,
    mimetype: "image/png",
  });
  await service.deleteProfilePhoto("user-123");
  await assert.rejects(service.getProfilePhoto("user-123"), NotFoundException);

  assert.equal(calls.at(-2).operation, "deleteMany");
  assert.deepEqual(calls.at(-2).query, { where: { userId: "user-123" } });
});
