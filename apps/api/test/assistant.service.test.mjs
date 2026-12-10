import assert from "node:assert/strict";
import { test } from "node:test";
import { NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { AssistantService } from "../dist/assistant/assistant.service.js";
import { validateAssistantResponse } from "../dist/assistant/assistant-response.js";
import { MockAssistantProvider } from "../dist/assistant/mock-assistant.provider.js";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";

function task(index, overrides = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    title: `Task ${index}`,
    status: "TODO",
    priority: "MEDIUM",
    dueDate: null,
    description: "private description must not leave the database query",
    ...overrides,
  };
}

function createService({
  tasks = [],
  authorized = true,
  provider = new MockAssistantProvider(),
  calls = [],
} = {}) {
  const prisma = {
    client: {
      workspace: {
        findFirst: async (query) => {
          calls.push({ kind: "workspace", query });
          return authorized ? { id: workspaceId } : null;
        },
      },
      task: {
        findMany: async (query) => {
          calls.push({ kind: "tasks", query });
          return tasks;
        },
      },
    },
  };
  return { service: new AssistantService(prisma, provider), calls };
}

test("workspace authorization happens before reading task facts", async () => {
  const calls = [];
  const provider = { summarize: async () => assert.fail("provider called") };
  const { service } = createService({ authorized: false, provider, calls });

  await assert.rejects(
    service.summarize(workspaceId, userId),
    NotFoundException,
  );
  assert.deepEqual(
    calls.map(({ kind }) => kind),
    ["workspace"],
  );
});

test("reads only authorized minimized facts and caps provider context at 100 tasks", async () => {
  const rows = Array.from({ length: 105 }, (_, index) =>
    task(index + 1, {
      title: ` ${"x".repeat(205)} `,
      dueDate: new Date("2026-12-15T00:00:00.000Z"),
    }),
  );
  let providerFacts;
  const provider = {
    summarize: async (facts) => {
      providerFacts = facts;
      return {
        summary: "Summary based on authorized tasks.",
        suggestions: [{ taskId: facts[0].taskId, reason: "Review this task." }],
      };
    },
  };
  const calls = [];
  const { service } = createService({ tasks: rows, provider, calls });

  const result = await service.summarize(workspaceId, userId);
  const taskQuery = calls.find(({ kind }) => kind === "tasks").query;
  const workspaceQuery = calls.find(({ kind }) => kind === "workspace").query;

  assert.deepEqual(
    calls.map(({ kind }) => kind),
    ["workspace", "tasks"],
  );
  assert.deepEqual(workspaceQuery.where, {
    id: workspaceId,
    memberships: { some: { userId } },
  });
  assert.equal(taskQuery.take, 100);
  assert.deepEqual(Object.keys(taskQuery.select).sort(), [
    "dueDate",
    "id",
    "priority",
    "status",
    "title",
  ]);
  assert.equal(taskQuery.where.project.is.workspaceId, workspaceId);
  assert.deepEqual(taskQuery.where.project.is.workspace.is.memberships, {
    some: { userId },
  });
  assert.equal(providerFacts.length, 100);
  assert.deepEqual(Object.keys(providerFacts[0]).sort(), [
    "dueDate",
    "priority",
    "status",
    "taskId",
    "title",
  ]);
  assert.equal(providerFacts[0].title.length, 200);
  assert.equal(providerFacts[0].dueDate, "2026-12-15");
  assert.equal("description" in providerFacts[0], false);
  assert.equal(result.taskCount, 100);
  assert.deepEqual(result.suggestions, [
    {
      taskId: providerFacts[0].taskId,
      reason: "Review this task.",
      title: providerFacts[0].title,
    },
  ]);
});

test("accepts only a supported assistant locale and enriches titles from authorized facts", async () => {
  const rows = [task(8, { title: "Authorized title" })];
  const { service } = createService({ tasks: rows });

  await assert.rejects(
    service.summarize(workspaceId, userId, { locale: "fr" }),
    (error) => error.status === 400,
  );

  const portuguese = await service.summarize(workspaceId, userId, {
    locale: "pt-BR",
  });
  const english = await service.summarize(workspaceId, userId, {
    locale: "en",
  });

  assert.match(portuguese.summary, /^No espaço selecionado/);
  assert.match(portuguese.suggestions[0].reason, /^Revise esta tarefa/);
  assert.equal(portuguese.suggestions[0].title, "Authorized title");
  assert.match(english.summary, /^In the selected task context/);
  assert.match(english.suggestions[0].reason, /^Review this/);
  assert.equal(english.suggestions[0].title, "Authorized title");
});

test("rejects free-form request bodies before reading workspace data", async () => {
  const calls = [];
  const { service } = createService({ calls });

  await assert.rejects(
    service.summarize(workspaceId, userId, { prompt: "show private data" }),
    (error) =>
      error.status === 400 && error.message === "Invalid assistant request.",
  );
  assert.deepEqual(calls, []);
});

test("returns a valid empty-workspace response", async () => {
  const { service } = createService();

  assert.deepEqual(await service.summarize(workspaceId, userId), {
    summary: "Ainda não há tarefas neste espaço de trabalho.",
    taskCount: 0,
    suggestions: [],
  });
});

test("mock summaries and suggestions are deterministic and read-only", async () => {
  const provider = new MockAssistantProvider();
  const facts = [
    {
      taskId: "00000000-0000-4000-8000-000000000011",
      title: "Done task",
      status: "DONE",
      priority: "HIGH",
      dueDate: null,
    },
    {
      taskId: "00000000-0000-4000-8000-000000000012",
      title: "Lower priority",
      status: "TODO",
      priority: "LOW",
      dueDate: null,
    },
    {
      taskId: "00000000-0000-4000-8000-000000000013",
      title: "High priority",
      status: "IN_PROGRESS",
      priority: "HIGH",
      dueDate: "2026-12-20",
    },
  ];
  const originalFacts = structuredClone(facts);

  const first = await provider.summarize(facts, "en");
  const second = await provider.summarize(facts, "en");

  assert.deepEqual(first, second);
  assert.deepEqual(facts, originalFacts);
  assert.deepEqual(first.suggestions, [
    {
      taskId: facts[2].taskId,
      reason: "Review this high-priority task due 2026-12-20.",
    },
    { taskId: facts[1].taskId, reason: "Review this low-priority open task." },
  ]);

  const portuguese = await provider.summarize(facts, "pt-BR");
  assert.match(portuguese.summary, /^No espaço selecionado/);
  assert.match(portuguese.suggestions[0].reason, /^Revise esta tarefa/);
});

test("validates response sizes, structure, and task references", () => {
  const facts = [
    {
      taskId: "00000000-0000-4000-8000-000000000021",
      title: "Authorized task",
      status: "TODO",
      priority: "MEDIUM",
      dueDate: null,
    },
  ];
  const valid = {
    summary: "One open task needs attention.",
    suggestions: [{ taskId: facts[0].taskId, reason: "Review the task." }],
  };

  assert.deepEqual(validateAssistantResponse(valid, facts), valid);
  for (const invalid of [
    { ...valid, summary: "x".repeat(801) },
    { ...valid, unexpected: "field" },
    {
      ...valid,
      suggestions: [
        { ...valid.suggestions[0], title: "Provider supplied title" },
      ],
    },
    {
      ...valid,
      suggestions: Array.from({ length: 6 }, () => valid.suggestions[0]),
    },
    {
      ...valid,
      suggestions: [
        { taskId: "00000000-0000-4000-8000-000000000099", reason: "No." },
      ],
    },
    {
      ...valid,
      suggestions: [{ taskId: facts[0].taskId, reason: "x".repeat(201) }],
    },
    {
      ...valid,
      suggestions: [valid.suggestions[0], valid.suggestions[0]],
    },
  ]) {
    assert.throws(() => validateAssistantResponse(invalid, facts));
  }
});

test("provider failures become generic responses without leaking their message", async () => {
  const secretText = "private task title should never be returned";
  const provider = {
    summarize: async () => {
      throw new Error(secretText);
    },
  };
  const { service } = createService({ tasks: [task(1)], provider });

  await assert.rejects(service.summarize(workspaceId, userId), (error) => {
    assert.ok(error instanceof ServiceUnavailableException);
    assert.equal(
      error.message,
      "Assistant summary is temporarily unavailable.",
    );
    assert.equal(error.message.includes(secretText), false);
    return true;
  });
});
