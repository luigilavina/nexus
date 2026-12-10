import type { AssistantLocale, AssistantTaskFact } from "./assistant.types";

export abstract class AssistantProvider {
  abstract summarize(
    tasks: readonly AssistantTaskFact[],
    locale: AssistantLocale,
  ): Promise<unknown>;
}
