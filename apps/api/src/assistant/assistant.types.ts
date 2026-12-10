export type AssistantTaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
export type AssistantTaskPriority = "LOW" | "MEDIUM" | "HIGH";

export interface AssistantTaskFact {
  taskId: string;
  title: string;
  status: AssistantTaskStatus;
  priority: AssistantTaskPriority;
  dueDate: string | null;
}

export interface AssistantSuggestion {
  taskId: string;
  reason: string;
}

export interface AssistantSummary {
  summary: string;
  suggestions: AssistantSuggestion[];
}
