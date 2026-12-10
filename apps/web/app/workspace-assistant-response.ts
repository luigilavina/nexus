export interface WorkspaceAssistantSuggestion {
	taskId: string;
	title: string;
	reason: string;
}

export interface WorkspaceAssistantSummary {
	summary: string;
	taskCount: number;
	suggestions: WorkspaceAssistantSuggestion[];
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

export function parseWorkspaceAssistantSummary(
	value: unknown,
): WorkspaceAssistantSummary | null {
	if (
		!isRecord(value) ||
		!hasExactKeys(value, ["summary", "taskCount", "suggestions"]) ||
		typeof value.summary !== "string" ||
		value.summary.length > 800 ||
		!Number.isInteger(value.taskCount) ||
		(value.taskCount as number) < 0 ||
		(value.taskCount as number) > 100 ||
		!Array.isArray(value.suggestions) ||
		value.suggestions.length > 5 ||
		value.suggestions.length > (value.taskCount as number)
	) {
		return null;
	}

	const seenTaskIds = new Set<string>();
	const suggestions: WorkspaceAssistantSuggestion[] = [];

	for (const suggestion of value.suggestions) {
		if (
			!isRecord(suggestion) ||
			!hasExactKeys(suggestion, ["taskId", "title", "reason"]) ||
			typeof suggestion.taskId !== "string" ||
			suggestion.taskId.length === 0 ||
			seenTaskIds.has(suggestion.taskId) ||
			typeof suggestion.title !== "string" ||
			suggestion.title.trim().length === 0 ||
			suggestion.title.length > 200 ||
			typeof suggestion.reason !== "string" ||
			suggestion.reason.trim().length === 0 ||
			suggestion.reason.length > 200
		) {
			return null;
		}

		seenTaskIds.add(suggestion.taskId);
		suggestions.push({
			taskId: suggestion.taskId,
			title: suggestion.title,
			reason: suggestion.reason,
		});
	}

	return {
		summary: value.summary,
		taskCount: value.taskCount as number,
		suggestions,
	};
}
