<script setup lang="ts">
import { AlertCircle, ArrowUpRight, ChevronRight, Loader2, Wrench } from "@lucide/vue";
import { computed, ref } from "vue";
import { z } from "zod";

import UiCopyButton from "../../../../shared/ui/UiCopyButton.vue";
import { useSpaceStore } from "../../session/space-store";
import {
  formatActivityInline,
  isRunning,
  isUnfinished,
  type ActivityItem,
  type ToolProgress,
} from "../conversation-activity-items";
import SpaceConversationSearchMatches from "./SpaceConversationSearchMatches.vue";
import SpaceConversationShimmerText from "./SpaceConversationShimmerText.vue";

const props = defineProps<{ item: ActivityItem; active: boolean }>();
const store = useSpaceStore();
const expanded = ref(false);

const createdNodeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("accepted_run"), nodeId: z.string() }),
  z.object({ type: z.literal("committed_receipt"), receipt: z.object({ nodeId: z.string().optional() }) }),
]);

function formatValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : JSON.stringify(value, null, 2);
}

const running = computed(() => props.active && isRunning(props.item));
const failed = computed(() => isUnfinished(props.item, props.active));
const inputSummary = computed(() => formatActivityInline(props.item.context));
const formattedInput = computed(() =>
  props.item.context !== undefined && props.item.context !== null ? formatValue(props.item.context) : "",
);
const formattedOutput = computed(() =>
  props.item.output !== undefined && props.item.output !== null ? formatValue(props.item.output) : "",
);
const hasPayload = computed(() => Boolean(formattedInput.value) || props.item.output !== undefined);
const createdNodeId = computed(() => {
  const parsed = createdNodeSchema.safeParse(props.item.output);
  if (!parsed.success) return undefined;
  return parsed.data.type === "accepted_run" ? parsed.data.nodeId : parsed.data.receipt.nodeId;
});

function formatProgress({ progress, total, message }: ToolProgress) {
  const amount = total == null ? `${progress}` : `${progress} / ${total}`;
  return message ? `${amount} · ${message}` : amount;
}

function toggleTool(event: Event) {
  expanded.value = (event.target as HTMLDetailsElement).open;
}
</script>

<template>
  <component
    :is="hasPayload ? 'details' : 'div'"
    data-testid="conversation-tool-item"
    class="group/tool min-w-0"
    @toggle="toggleTool($event)"
  >
    <component
      :is="hasPayload ? 'summary' : 'div'"
      class="-mx-1.5 flex min-w-0 list-none items-center gap-2 rounded-md px-1.5 py-1 transition-colors [&::-webkit-details-marker]:hidden"
      :class="
        hasPayload
          ? 'cursor-pointer select-none hover:bg-surface-control/55 hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus'
          : ''
      "
    >
      <Loader2 v-if="running" class="size-3.5 shrink-0 animate-spin text-fg-accent" :stroke-width="2" />
      <AlertCircle v-else-if="failed" class="size-3.5 shrink-0 text-fg-danger" :stroke-width="1.8" />
      <Wrench
        v-else
        class="size-3.5 shrink-0 text-fg-tertiary/85 transition-colors group-hover/tool:text-fg-secondary"
        :stroke-width="1.65"
      />

      <SpaceConversationShimmerText v-if="running" class="shrink-0 font-medium">
        {{ item.title }}
      </SpaceConversationShimmerText>
      <span
        v-else
        class="shrink-0 text-caption font-medium text-fg-secondary transition-colors group-hover/tool:text-fg-primary"
      >
        {{ item.title }}
      </span>

      <span v-if="inputSummary" class="min-w-0 flex-1 truncate font-mono text-[11px] text-fg-tertiary/80">
        {{ inputSummary }}
      </span>
      <span v-else class="flex-1" />

      <span
        v-if="running && item.progress"
        role="status"
        class="shrink-0 text-[11px] text-fg-tertiary tabular-nums"
      >
        {{ formatProgress(item.progress) }}
      </span>
      <ChevronRight
        v-if="hasPayload"
        class="size-3.5 shrink-0 text-fg-tertiary opacity-40 transition-[opacity,transform] duration-150 group-open/tool:rotate-90 group-open/tool:opacity-100 group-hover/tool:opacity-100"
      />
    </component>

    <div
      v-if="expanded && hasPayload"
      class="mt-1 mb-1.5 ml-4.5 min-w-0 overflow-hidden rounded-lg border border-stroke-divider/75 bg-surface-canvas/90"
    >
      <div v-if="formattedInput" class="min-w-0">
        <div
          class="flex items-center justify-between border-b border-stroke-divider/60 bg-surface-muted/50 px-2.5 py-1"
        >
          <span class="text-[11px] font-medium text-fg-tertiary">
            {{ $t("spaces.conversation.activity.input") }}
          </span>
          <UiCopyButton
            :text="formattedInput"
            :label="$t('spaces.conversation.messages.copy')"
            :copied-label="$t('spaces.conversation.messages.copied')"
            :error-message="$t('spaces.conversation.messages.copyFailed')"
          />
        </div>
        <pre
          class="max-h-48 overflow-auto px-2.5 py-2 font-mono text-[11.5px] leading-relaxed wrap-break-word whitespace-pre-wrap text-fg-secondary select-text"
          >{{ formattedInput }}</pre>
      </div>

      <div
        v-if="item.output !== undefined"
        class="min-w-0"
        :class="formattedInput && 'border-t border-stroke-divider/70'"
      >
        <div
          class="flex items-center justify-between border-b border-stroke-divider/60 bg-surface-muted/50 px-2.5 py-1"
        >
          <span class="text-[11px] font-medium text-fg-tertiary">
            {{ $t("spaces.conversation.activity.output") }}
          </span>
          <UiCopyButton
            v-if="item.outputName !== 'search-knowledge' && formattedOutput"
            :text="formattedOutput"
            :label="$t('spaces.conversation.messages.copy')"
            :copied-label="$t('spaces.conversation.messages.copied')"
            :error-message="$t('spaces.conversation.messages.copyFailed')"
          />
        </div>
        <div v-if="item.outputName === 'search-knowledge'" class="p-2">
          <SpaceConversationSearchMatches :value="item.output" />
        </div>
        <pre
          v-else
          class="max-h-60 overflow-auto px-2.5 py-2 font-mono text-[11.5px] leading-relaxed wrap-break-word whitespace-pre-wrap text-fg-secondary select-text"
          >{{ formattedOutput }}</pre>
      </div>

      <div v-if="createdNodeId" class="border-t border-stroke-divider/60 px-2.5 py-1.5">
        <button
          type="button"
          class="inline-flex items-center gap-1 text-caption-sm font-medium text-fg-accent hover:underline focus-visible:outline-2 focus-visible:outline-stroke-focus"
          @click="store.requestReveal([createdNodeId], 'focus')"
        >
          <span>{{ $t("spaces.conversation.actions.viewCreated") }}</span>
          <ArrowUpRight class="size-3" :stroke-width="1.8" />
        </button>
      </div>
    </div>
  </component>
</template>
