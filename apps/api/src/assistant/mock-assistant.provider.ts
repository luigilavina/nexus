import { Injectable } from "@nestjs/common";
import { AssistantProvider } from "./assistant.provider";
import type { AssistantTaskFact } from "./assistant.types";

const priorityRank = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;

@Injectable()
export class MockAssistantProvider extends AssistantProvider {
  async summarize(tasks: readonly AssistantTaskFact[]): Promise<unknown> {
    if (tasks.length === 0) {
      return {
        summary: "No tasks are available in this workspace yet.",
        suggestions: [],
      };
    }

    const counts = {
      TODO: tasks.filter((task) => task.status === "TODO").length,
      IN_PROGRESS: tasks.filter((task) => task.status === "IN_PROGRESS").length,
      DONE: tasks.filter((task) => task.status === "DONE").length,
    };
    const summary = `In the selected task context, ${counts.TODO} ${counts.TODO === 1 ? "task is" : "tasks are"} to do, ${counts.IN_PROGRESS} ${counts.IN_PROGRESS === 1 ? "is" : "are"} in progress, and ${counts.DONE} ${counts.DONE === 1 ? "is" : "are"} complete.`;
    const suggestions = tasks
      .filter((task) => task.status !== "DONE")
      .slice()
      .sort(
        (left, right) =>
          priorityRank[left.priority] - priorityRank[right.priority] ||
          (left.dueDate ?? "9999-12-31").localeCompare(
            right.dueDate ?? "9999-12-31",
          ) ||
          left.taskId.localeCompare(right.taskId),
      )
      .slice(0, 5)
      .map((task) => ({
        taskId: task.taskId,
        reason: task.dueDate
          ? `Review this ${task.priority.toLowerCase()}-priority task due ${task.dueDate}.`
          : `Review this ${task.priority.toLowerCase()}-priority open task.`,
      }));

    return { summary, suggestions };
  }
}
