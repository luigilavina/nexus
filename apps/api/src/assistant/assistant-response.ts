import type {
  AssistantProviderSuggestion,
  AssistantProviderSummary,
  AssistantTaskFact,
} from "./assistant.types";

export const MAX_ASSISTANT_SUMMARY_LENGTH = 800;
export const MAX_ASSISTANT_SUGGESTIONS = 5;
export const MAX_ASSISTANT_REASON_LENGTH = 200;

export class InvalidAssistantResponseError extends Error {
  constructor() {
    super("Invalid assistant response.");
    this.name = "InvalidAssistantResponseError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return (
    actual.length === expected.length &&
    actual.every((key, index) => key === expected[index])
  );
}

function invalidResponse(): never {
  throw new InvalidAssistantResponseError();
}

export function validateAssistantResponse(
  value: unknown,
  tasks: readonly AssistantTaskFact[],
): AssistantProviderSummary {
  if (!isRecord(value) || !hasExactKeys(value, ["summary", "suggestions"])) {
    return invalidResponse();
  }

  if (
    typeof value.summary !== "string" ||
    value.summary.length > MAX_ASSISTANT_SUMMARY_LENGTH ||
    (tasks.length > 0 && value.summary.trim().length === 0) ||
    !Array.isArray(value.suggestions) ||
    value.suggestions.length > MAX_ASSISTANT_SUGGESTIONS
  ) {
    return invalidResponse();
  }

  const allowedTaskIds = new Set(tasks.map((task) => task.taskId));
  const suggestedTaskIds = new Set<string>();
  const suggestions: AssistantProviderSuggestion[] = [];

  for (const suggestion of value.suggestions) {
    if (
      !isRecord(suggestion) ||
      !hasExactKeys(suggestion, ["taskId", "reason"]) ||
      typeof suggestion.taskId !== "string" ||
      !allowedTaskIds.has(suggestion.taskId) ||
      suggestedTaskIds.has(suggestion.taskId) ||
      typeof suggestion.reason !== "string" ||
      suggestion.reason.trim().length === 0 ||
      suggestion.reason.length > MAX_ASSISTANT_REASON_LENGTH
    ) {
      return invalidResponse();
    }

    suggestedTaskIds.add(suggestion.taskId);
    suggestions.push({ taskId: suggestion.taskId, reason: suggestion.reason });
  }

  return { summary: value.summary, suggestions };
}
