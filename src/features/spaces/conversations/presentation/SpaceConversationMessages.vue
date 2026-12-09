<script setup lang="ts">
import { ArrowDown } from "@lucide/vue";
import { computed, nextTick, useTemplateRef, watch } from "vue";

import type { ConversationMessage } from "../../../../shared/contracts/generated/spaces/ConversationMessage";
import type { RunEvent } from "../../../../shared/contracts/generated/spaces/RunEvent";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import type { LiveTranscript } from "../conversation-transcript";
import { applyLiveToTurns, groupConversationTurns } from "../conversation-turns";
import { useConversationScroll } from "../use-conversation-scroll";
import SpaceConversationEmptyGuide from "./SpaceConversationEmptyGuide.vue";
import SpaceConversationTurn from "./SpaceConversationTurn.vue";

const EMPTY_EVENTS: RunEvent[] = [];

const props = defineProps<{
  messages: readonly ConversationMessage[];
  eventsByRunId: Readonly<Record<string, RunEvent[]>>;
  activeRunId?: string | undefined;
  busy: boolean;
  preparing: boolean;
  producing?: boolean | undefined;
  live: LiveTranscript | undefined;
  hasOlder: boolean;
  loadingOlder: boolean;
  scrollKey: string;
  savedScrollTop?: number | undefined;
}>();
const emit = defineEmits<{
  loadOlder: [];
  branch: [message: ConversationMessage];
  regenerate: [message: ConversationMessage];
  quote: [text: string];
  scrollPosition: [key: string, top: number];
  suggest: [prompt: string];
  inspectActivity: [runId: string];
}>();
const baseTurns = computed(() => groupConversationTurns(props.messages));
const turns = computed(() =>
  applyLiveToTurns(baseTurns.value, {
    activeRunId: props.activeRunId,
    live: props.live,
    preparing: props.preparing,
    producing: props.producing,
  }),
);
const scroller = useTemplateRef<HTMLDivElement>("scroller");
const { atTail, rows, totalSize, measureElement, updateScrollPosition, scrollToTail, loadOlder } =
  useConversationScroll(
    scroller,
    {
      get rows() {
        return turns.value;
      },
      get live() {
        return props.live;
      },
      get loadingOlder() {
        return props.loadingOlder;
      },
      get scrollKey() {
        return props.scrollKey;
      },
      get savedScrollTop() {
        return props.savedScrollTop;
      },
    },
    {
      loadOlder: () => emit("loadOlder"),
      remember: (key, top) => emit("scrollPosition", key, top),
    },
  );
watch(
  () => props.eventsByRunId,
  async () => {
    if (!atTail.value) return;
    await nextTick();
    scrollToTail();
  },
);
</script>

<template>
  <div class="relative flex h-full min-h-0 flex-col overflow-hidden">
    <div v-if="hasOlder" class="shrink-0 px-3 pt-2 pb-1 text-center">
      <UiButton size="sm" variant="ghost" :disabled="loadingOlder" @click="loadOlder">
        {{ $t("spaces.conversation.messages.loadOlder") }}
      </UiButton>
    </div>
    <div class="relative flex min-h-0 flex-1 overflow-hidden">
      <div
        ref="scroller"
        class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pt-4 pb-6"
        @scroll.passive="updateScrollPosition"
      >
        <div v-if="turns.length === 0 && !busy" class="flex min-h-full flex-col">
          <SpaceConversationEmptyGuide @select="(value) => emit('suggest', value)" />
        </div>
        <div v-else class="relative w-full" :style="{ height: `${totalSize}px` }">
          <div
            v-for="row in rows"
            :key="turns[row.index]!.id"
            :ref="measureElement"
            :data-index="row.index"
            class="absolute top-0 left-0 w-full pb-6"
            :style="{ transform: `translateY(${row.start}px)` }"
          >
            <SpaceConversationTurn
              :turn="turns[row.index]!"
              :events="
                turns[row.index]!.runId
                  ? (eventsByRunId[turns[row.index]!.runId!] ?? EMPTY_EVENTS)
                  : EMPTY_EVENTS
              "
              :messages="messages"
              :busy="busy"
              @branch="emit('branch', $event)"
              @regenerate="emit('regenerate', $event)"
              @quote="emit('quote', $event)"
              @inspect-activity="emit('inspectActivity', $event)"
            />
          </div>
        </div>
      </div>
      <UiScrollEdgeFade surface="panel" top-class="h-5" bottom-class="h-8" />
    </div>
    <Transition
      enter-active-class="transition-[opacity,transform] duration-150 ease-standard"
      leave-active-class="transition-[opacity,transform] duration-100 ease-standard"
      enter-from-class="translate-y-1 opacity-0"
      leave-to-class="translate-y-1 opacity-0"
    >
      <UiButton
        v-if="!atTail && turns.length > 0"
        size="sm"
        variant="secondary"
        class="absolute inset-x-0 bottom-3 z-20 mx-auto w-fit gap-1 rounded-full border border-stroke-default bg-surface-overlay/95 shadow-popover backdrop-blur-md"
        @click="scrollToTail"
      >
        <ArrowDown class="size-3.5" />
        {{ $t("spaces.conversation.messages.new") }}
      </UiButton>
    </Transition>
  </div>
</template>
