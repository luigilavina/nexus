import assert from "node:assert/strict";
import { test } from "node:test";
import { parseWorkspaceAssistantSummary } from "./workspace-assistant-response.ts";

const validSummary = {
	summary: "Há uma tarefa em andamento.",
	taskCount: 1,
	suggestions: [
		{
			taskId: "task-1",
			title: "Review the project plan",
			reason: "Esta tarefa tem prioridade alta.",
		},
	],
};

test("parses the bounded summary and server-derived suggestion display fields", () => {
	assert.deepEqual(parseWorkspaceAssistantSummary(validSummary), validSummary);
});

test("accepts an empty workspace with no suggestions", () => {
	assert.deepEqual(
		parseWorkspaceAssistantSummary({
			summary: "Ainda não há tarefas.",
			taskCount: 0,
			suggestions: [],
		}),
		{ summary: "Ainda não há tarefas.", taskCount: 0, suggestions: [] },
	);
});

test("rejects malformed, oversized, duplicate, or missing display data", () => {
	for (const invalid of [
		{ ...validSummary, summary: "x".repeat(801) },
		{ ...validSummary, taskCount: 101 },
		{ ...validSummary, unexpected: true },
		{
			...validSummary,
			suggestions: Array.from({ length: 6 }, () => validSummary.suggestions[0]),
		},
		{
			...validSummary,
			suggestions: [{ ...validSummary.suggestions[0], title: " " }],
		},
		{
			...validSummary,
			suggestions: [validSummary.suggestions[0], validSummary.suggestions[0]],
		},
		{ ...validSummary, taskCount: 0 },
	]) {
		assert.equal(parseWorkspaceAssistantSummary(invalid), null);
	}
});
