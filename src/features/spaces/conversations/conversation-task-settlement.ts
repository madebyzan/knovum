import { normalizeError } from "../../../foundation/errors/app-error";
import type { ConversationTaskAccepted } from "../../../shared/contracts/generated/spaces/ConversationTaskAccepted";
import type { ConversationTaskUpdate } from "../../../shared/contracts/generated/spaces/ConversationTaskUpdate";
import { loadConversationTaskError } from "./conversation-ipc";

type FinishedUpdate = Extract<ConversationTaskUpdate, { type: "finished" }>;

interface ConversationTaskSettlementInput {
  accepted: ConversationTaskAccepted;
  outcome: FinishedUpdate;
  spaceId: string;
  project: (task: ConversationTaskAccepted, spaceId: string) => Promise<void>;
}

const successfulStates = new Set(["succeeded", "paused", "waiting", "cancelled"]);

export async function settleConversationTask(input: ConversationTaskSettlementInput) {
  let projectionError: Error | undefined;

  function fail(primary: Error): never {
    if (!projectionError) throw primary;
    throw new AggregateError([primary, projectionError], primary.message, { cause: primary });
  }

  try {
    await input.project(input.accepted, input.spaceId);
  } catch (reason) {
    projectionError = normalizeError(reason);
  }
  if (input.outcome.error) fail(normalizeError(input.outcome.error));
  if (successfulStates.has(input.outcome.state)) {
    if (projectionError) throw projectionError;
    return;
  }
  let reason: string | null;
  try {
    reason = await loadConversationTaskError(input.accepted.runId);
  } catch (error) {
    fail(normalizeError(error));
  }
  fail(new Error(reason ?? `Conversation task ended as ${input.outcome.state}`));
}
