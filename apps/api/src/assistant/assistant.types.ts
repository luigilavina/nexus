export type AssistantTaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
export type AssistantTaskPriority = "LOW" | "MEDIUM" | "HIGH";
export type AssistantLocale = "pt-BR" | "en";

export interface AssistantTaskFact {
  taskId: string;
  title: string;
  status: AssistantTaskStatus;
  priority: AssistantTaskPriority;
  dueDate: string | null;
}

export interface AssistantProviderSuggestion {
  taskId: string;
  reason: string;
}

export interface AssistantProviderSummary {
  summary: string;
  suggestions: AssistantProviderSuggestion[];
}

export interface AssistantSuggestion extends AssistantProviderSuggestion {
  title: string;
}

export interface AssistantSummary {
  summary: string;
  taskCount: number;
  suggestions: AssistantSuggestion[];
}
