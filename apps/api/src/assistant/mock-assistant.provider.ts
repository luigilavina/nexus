import { Injectable } from "@nestjs/common";
import { AssistantProvider } from "./assistant.provider";
import type { AssistantLocale, AssistantTaskFact } from "./assistant.types";

const priorityRank = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;

@Injectable()
export class MockAssistantProvider extends AssistantProvider {
  async summarize(
    tasks: readonly AssistantTaskFact[],
    locale: AssistantLocale = "pt-BR",
  ): Promise<unknown> {
    if (tasks.length === 0) {
      return {
        summary:
          locale === "pt-BR"
            ? "Ainda não há tarefas neste espaço de trabalho."
            : "No tasks are available in this workspace yet.",
        suggestions: [],
      };
    }

    const counts = {
      TODO: tasks.filter((task) => task.status === "TODO").length,
      IN_PROGRESS: tasks.filter((task) => task.status === "IN_PROGRESS").length,
      DONE: tasks.filter((task) => task.status === "DONE").length,
    };
    const summary =
      locale === "pt-BR"
        ? `No espaço selecionado, ${counts.TODO} ${counts.TODO === 1 ? "tarefa está" : "tarefas estão"} a fazer, ${counts.IN_PROGRESS} ${counts.IN_PROGRESS === 1 ? "está" : "estão"} em andamento e ${counts.DONE} ${counts.DONE === 1 ? "foi concluída" : "foram concluídas"}.`
        : `In the selected task context, ${counts.TODO} ${counts.TODO === 1 ? "task is" : "tasks are"} to do, ${counts.IN_PROGRESS} ${counts.IN_PROGRESS === 1 ? "is" : "are"} in progress, and ${counts.DONE} ${counts.DONE === 1 ? "is" : "are"} complete.`;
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
      .map((task) => {
        const priority =
          locale === "pt-BR"
            ? { LOW: "baixa", MEDIUM: "média", HIGH: "alta" }[task.priority]
            : task.priority.toLowerCase();
        return {
          taskId: task.taskId,
          reason:
            locale === "pt-BR"
              ? task.dueDate
                ? `Revise esta tarefa de prioridade ${priority} com prazo em ${task.dueDate}.`
                : `Revise esta tarefa aberta de prioridade ${priority}.`
              : task.dueDate
                ? `Review this ${priority}-priority task due ${task.dueDate}.`
                : `Review this ${priority}-priority open task.`,
        };
      });

    return { summary, suggestions };
  }
}
