<script setup lang="ts">
import { computed } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { ToolOperationDecision } from "../../../../shared/contracts/generated/spaces/ToolOperationDecision";
import UiButton from "../../../../shared/ui/UiButton.vue";
import { toolOperationPresentation } from "../tool-operation-presentation";
import { useToolInterventions, type McpInteractionAnswer } from "../use-tool-interventions";
import McpElicitationForm from "./McpElicitationForm.vue";

const props = defineProps<{ runId: string; revision: number }>();
const { query, interactions, mutation, answering } = useToolInterventions(
  () => props.runId,
  () => props.revision,
);
const pending = computed(() =>
  (query.data.value ?? [])
    .filter(
      (operation) =>
        (operation.state === "prepared" && !operation.approval) ||
        (operation.state === "outcome_unknown" && !operation.resolution),
    )
    .map((operation) => ({ operation, presentation: toolOperationPresentation(operation) })),
);
function decide(operationId: string, decision: ToolOperationDecision) {
  mutation.mutate({ operationId, decision });
}
function answer(interactionId: string, response: McpInteractionAnswer) {
  answering.mutate({ interactionId, response });
}
</script>

<template>
  <section class="max-h-64 shrink-0 overflow-auto" data-testid="conversation-tool-interventions">
    <p
      v-if="query.error.value || interactions.error.value || mutation.error.value || answering.error.value"
      role="alert"
      class="px-3 text-caption text-fg-danger"
    >
      {{
        getErrorMessage(
          query.error.value || interactions.error.value || mutation.error.value || answering.error.value,
        )
      }}
    </p>
    <article
      v-for="{ operation, presentation } in pending"
      :key="operation.id"
      class="space-y-2 border-t border-stroke-divider p-3"
    >
      <h3 class="text-body font-medium">{{ $t(presentation.titleKey) }}</h3>
      <p v-if="presentation.descriptionKey" class="text-caption text-fg-tertiary">
        {{ $t(presentation.descriptionKey) }}
      </p>
      <p class="text-caption">
        {{ operation.name }} · {{ $t("spaces.conversation.toolOperations.attempt") }}
        {{ operation.attempt }}
      </p>
      <pre class="max-h-32 overflow-auto rounded-sm bg-surface-control p-2 text-caption">{{
        presentation.subject
      }}</pre>
      <div v-if="operation.state === 'prepared'" class="flex gap-2">
        <UiButton size="sm" :disabled="mutation.isPending.value" @click="decide(operation.id, 'approve')">{{
          $t("spaces.conversation.toolOperations.approval.allow")
        }}</UiButton
        ><UiButton
          size="sm"
          variant="dangerSubtle"
          :disabled="mutation.isPending.value"
          @click="decide(operation.id, 'deny')"
          >{{ $t("spaces.conversation.toolOperations.approval.deny") }}</UiButton
        >
      </div>
      <div v-else class="flex gap-2">
        <UiButton
          size="sm"
          :disabled="mutation.isPending.value"
          @click="decide(operation.id, 'new_attempt')"
          >{{ $t("spaces.conversation.toolOperations.outcomeUnknown.retry") }}</UiButton
        ><UiButton
          size="sm"
          variant="dangerSubtle"
          :disabled="mutation.isPending.value"
          @click="decide(operation.id, 'stop')"
          >{{ $t("spaces.conversation.toolOperations.outcomeUnknown.stop") }}</UiButton
        >
      </div>
    </article>
    <McpElicitationForm
      v-for="interaction in interactions.data.value"
      :key="interaction.id"
      :interaction="interaction"
      :busy="answering.isPending.value"
      @answer="answer"
    />
  </section>
</template>
