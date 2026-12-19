<script setup lang="ts">
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { ConversationMessage } from "../../../../shared/contracts/generated/spaces/ConversationMessage";
import type { RunEvent } from "../../../../shared/contracts/generated/spaces/RunEvent";
import UiMarkdown from "../../../../shared/rich-content/UiMarkdown.vue";
import { spaceActionLabel } from "../../actions/catalog/action-label";
import { conversationToolItems } from "../conversation-activity-projection";
import { conversationTimeline, partitionTurnTimeline } from "../conversation-timeline";
import { recordedTranscript, type TranscriptStep } from "../conversation-transcript";
import type { ConversationTurn } from "../conversation-turns";
import SpaceConversationMessage from "./SpaceConversationMessage.vue";
import SpaceConversationPlan from "./SpaceConversationPlan.vue";
import SpaceConversationProcess from "./SpaceConversationProcess.vue";
import SpaceConversationShimmerText from "./SpaceConversationShimmerText.vue";

const props = defineProps<{
  turn: ConversationTurn;
  events: readonly RunEvent[];
  messages: readonly ConversationMessage[];
  busy: boolean;
}>();
const emit = defineEmits<{
  branch: [message: ConversationMessage];
  regenerate: [message: ConversationMessage];
  quote: [text: string];
  inspectActivity: [runId: string];
}>();
const { t } = useI18n();
const tools = computed(() =>
  props.turn.runId
    ? conversationToolItems({
        events: props.events,
        messages: props.messages,
        runId: props.turn.runId,
        labels: {
          action: (actionId) => spaceActionLabel(actionId),
          default: t("spaces.conversation.activity.tool"),
        },
      })
    : new Map(),
);
const transcript = computed((): readonly TranscriptStep[] => {
  const { live, runId, answers } = props.turn;
  if (live) return live;
  if (!runId) return answers.map((message) => ({ kind: "answer", message }));
  return recordedTranscript(
    { runId, events: props.events, messages: props.messages, answers },
    tools.value.keys(),
  );
});
const blocks = computed(() => conversationTimeline(transcript.value, tools.value));
const partitioned = computed(() =>
  partitionTurnTimeline(blocks.value, props.turn.active ? "active" : "settled"),
);

const waiting = computed(() => {
  if (!props.turn.active || blocks.value.length) return undefined;
  return props.turn.runId
    ? "spaces.conversation.activity.generating"
    : "spaces.conversation.conversations.preparing";
});

watch(
  () => props.turn.runId,
  (runId) => {
    if (runId) emit("inspectActivity", runId);
  },
  { immediate: true },
);
</script>

<template>
  <article class="flex min-w-0 flex-col gap-2.5">
    <SpaceConversationMessage v-if="turn.prompt" :message="turn.prompt" :busy="busy" />
    <div v-if="turn.runId || waiting || blocks.length" class="flex min-w-0 flex-col gap-2.5">
      <SpaceConversationPlan v-if="turn.runId" :events="events" :active="turn.active" />
      <p v-if="waiting" role="status" class="flex items-center py-1 text-caption text-fg-secondary">
        <SpaceConversationShimmerText indicator>{{ $t(waiting) }}</SpaceConversationShimmerText>
      </p>
      <SpaceConversationProcess
        v-if="partitioned.process.length"
        :blocks="partitioned.process"
        :active="turn.active"
        :has-final-answer="partitioned.hasFinalAnswer"
      />
      <template v-for="block in partitioned.finalBlocks" :key="block.key">
        <SpaceConversationMessage
          v-if="block.kind === 'answer'"
          :message="block.message"
          :actions="block.final"
          :busy="busy"
          @branch="emit('branch', block.message)"
          @regenerate="emit('regenerate', block.message)"
          @quote="emit('quote', $event)"
        />
        <UiMarkdown
          v-else-if="block.kind === 'text'"
          :content="block.text"
          class="w-full min-w-0 text-body leading-relaxed wrap-break-word text-fg-primary"
        />
      </template>
    </div>
  </article>
</template>
