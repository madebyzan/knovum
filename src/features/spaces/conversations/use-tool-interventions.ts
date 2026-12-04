import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, watch, type MaybeRefOrGetter, toValue } from "vue";

import type { ToolOperationDecision } from "../../../shared/contracts/generated/spaces/ToolOperationDecision";
import {
  answerMcpUserInteraction,
  decideConversationToolOperation,
  listConversationToolOperations,
  listMcpUserInteractions,
} from "./tool-operation-ipc";

export type McpInteractionAnswer = Parameters<typeof answerMcpUserInteraction>[1];

export function useToolInterventions(runId: MaybeRefOrGetter<string>, revision: MaybeRefOrGetter<number>) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: computed(() => ["conversation-tool-interventions", toValue(runId)]),
    queryFn: () => listConversationToolOperations(toValue(runId)),
  });
  const interactions = useQuery({
    queryKey: computed(() => ["conversation-mcp-interactions", toValue(runId)]),
    queryFn: () => listMcpUserInteractions(toValue(runId)),
  });
  const mutation = useMutation({
    mutationFn: ({ operationId, decision }: { operationId: string; decision: ToolOperationDecision }) =>
      decideConversationToolOperation(operationId, decision),
    onSuccess: () => client.invalidateQueries({ queryKey: ["conversation-tool-interventions"] }),
  });
  const answering = useMutation({
    mutationFn: ({
      interactionId,
      response,
    }: {
      interactionId: string;
      response: Parameters<typeof answerMcpUserInteraction>[1];
    }) => answerMcpUserInteraction(interactionId, response),
    onSuccess: () => client.invalidateQueries({ queryKey: ["conversation-mcp-interactions"] }),
  });
  watch(
    () => toValue(revision),
    () => {
      void client.invalidateQueries({ queryKey: ["conversation-tool-interventions", toValue(runId)] });
      void client.invalidateQueries({ queryKey: ["conversation-mcp-interactions", toValue(runId)] });
    },
  );
  return { query, interactions, mutation, answering };
}
