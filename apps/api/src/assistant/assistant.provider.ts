import type { AssistantTaskFact } from "./assistant.types";

export abstract class AssistantProvider {
  abstract summarize(tasks: readonly AssistantTaskFact[]): Promise<unknown>;
}
