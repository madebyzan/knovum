<script setup lang="ts">
import { Check, ChevronRight, CircleAlert } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { formatActivityInline } from "../conversation-activity-projection";
import { summarizeProcessBlocks, type TimelineBlock } from "../conversation-timeline";
import SpaceConversationShimmerText from "./SpaceConversationShimmerText.vue";
import SpaceConversationThinking from "./SpaceConversationThinking.vue";
import SpaceConversationToolActivity from "./SpaceConversationToolActivity.vue";

const props = defineProps<{
  blocks: readonly TimelineBlock[];
  active: boolean;
  hasFinalAnswer: boolean;
}>();

const { t } = useI18n();
// null follows automatic lifecycle: expanded live while actively working, folded cleanly into a
// single summary pill once the final answer begins/settles. Clicking pins the user's preference.
const userExpanded = shallowRef<boolean | null>(null);

const working = computed(() => props.active && !props.hasFinalAnswer);
const expanded = computed(() => (userExpanded.value !== null ? userExpanded.value : working.value));
const summary = computed(() => summarizeProcessBlocks(props.blocks, props.active ? "active" : "settled"));

function formatThinkingLabel(seconds: number): string {
  if (seconds >= 60) {
    return t("spaces.conversation.activity.thoughtForMinutes", {
      minutes: Math.floor(seconds / 60),
      seconds: seconds % 60,
    });
  }
  return seconds >= 1
    ? t("spaces.conversation.activity.thoughtFor", { seconds })
    : t("spaces.conversation.activity.thought");
}

const settledSummary = computed(() => {
  const parts: string[] = [];
  if (summary.value.thinkingCount > 0) parts.push(formatThinkingLabel(summary.value.totalThinkingSeconds));
  if (summary.value.toolCount > 0) {
    parts.push(t("spaces.conversation.activity.actionsCount", { count: summary.value.toolCount }));
  }
  return parts.join(" · ") || t("spaces.conversation.activity.thought");
});

const liveHeadline = computed(() => {
  if (summary.value.runningTool) {
    return t("spaces.conversation.activity.runningTool", {
      title: summary.value.runningTool.title,
    });
  }
  if (summary.value.isThinkingNow) return t("spaces.conversation.activity.thinking");
  return t("spaces.conversation.activity.running", { count: Math.max(1, summary.value.toolCount) });
});

const liveToolContext = computed(() =>
  summary.value.runningTool ? formatActivityInline(summary.value.runningTool.context) : undefined,
);

function blockPlainText(block: Extract<TimelineBlock, { kind: "answer" }>): string {
  return block.message.content.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("\n\n")
    .trim();
}

const timelineBlocks = computed(() =>
  props.blocks.map((block) => ({
    block,
    plainText: block.kind === "answer" ? blockPlainText(block) : "",
  })),
);

function toggle() {
  userExpanded.value = !expanded.value;
}
</script>

<template>
  <section data-testid="conversation-process" class="w-full min-w-0 text-caption text-fg-secondary">
    <button
      type="button"
      data-testid="conversation-process-toggle"
      :aria-expanded="expanded"
      class="group/pill flex w-fit max-w-full cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition-colors select-none focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :class="
        expanded
          ? 'border-stroke-default/80 bg-surface-control/55 text-fg-primary hover:bg-surface-control/80'
          : 'border-stroke-divider/75 bg-surface-muted/45 text-fg-secondary hover:border-stroke-default/80 hover:bg-surface-control/70 hover:text-fg-primary'
      "
      @click="toggle"
    >
      <template v-if="working">
        <SpaceConversationShimmerText indicator class="shrink-0 font-medium">
          {{ liveHeadline }}
        </SpaceConversationShimmerText>
        <span v-if="liveToolContext" class="min-w-0 truncate font-mono text-[11px] text-fg-tertiary">
          {{ liveToolContext }}
        </span>
      </template>
      <template v-else>
        <CircleAlert
          v-if="summary.hasUnfinished"
          class="size-3.5 shrink-0 text-fg-warning"
          :stroke-width="1.75"
        />
        <Check v-else class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.75" />
        <span class="truncate font-medium tabular-nums">{{ settledSummary }}</span>
      </template>
      <ChevronRight
        class="size-3.5 shrink-0 text-fg-tertiary transition-transform duration-150"
        :class="expanded && 'rotate-90'"
      />
    </button>

    <div
      v-if="expanded"
      data-testid="conversation-process-timeline"
      class="mt-2 ml-2.5 min-w-0 space-y-1 border-l border-stroke-divider/75 pb-0.5 pl-3.5"
    >
      <template v-for="({ block, plainText }, index) in timelineBlocks" :key="block.key">
        <SpaceConversationThinking
          v-if="block.kind === 'thinking'"
          :class="index > 0 && 'pt-1'"
          :text="block.text"
          :duration-ms="block.durationMs"
          :active="working && index === timelineBlocks.length - 1"
        />
        <div v-else-if="block.kind === 'tools'" class="min-w-0 space-y-0.5">
          <SpaceConversationToolActivity
            v-for="item in block.items"
            :key="item.id"
            :item="item"
            :active="active"
          />
        </div>
        <p
          v-else-if="block.kind === 'text'"
          class="py-1 text-caption leading-relaxed wrap-break-word whitespace-pre-wrap text-fg-secondary/90"
        >
          {{ block.text.trim() }}
        </p>
        <p
          v-else-if="plainText"
          class="py-1 text-caption leading-relaxed wrap-break-word whitespace-pre-wrap text-fg-secondary/90"
        >
          {{ plainText }}
        </p>
      </template>
    </div>
  </section>
</template>
