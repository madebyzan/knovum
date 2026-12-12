<script setup lang="ts">
import { ChevronRight } from "@lucide/vue";
import { nextTick, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import {
  formatReaderSnapshotLocation,
  type ReaderLocationSnapshot,
} from "../../model/reading/reader-navigation-snapshot";
import { useSpaceStore } from "../../session/space-store";

const props = defineProps<{
  entries: readonly ReaderLocationSnapshot[];
  activeIndex: number;
}>();

const emit = defineEmits<{
  jump: [index: number];
}>();

const { t } = useI18n();
const store = useSpaceStore();
const rail = useTemplateRef<HTMLElement>("rail");

function entryTitle(entry: ReaderLocationSnapshot): string {
  const liveTitle = store.nodeById.get(entry.nodeId)?.data.title.trim();
  return liveTitle || entry.nodeTitle?.trim() || t("spaces.inspector.reader.referenceUnavailableTitle");
}

function entryLocation(entry: ReaderLocationSnapshot): string | undefined {
  return formatReaderSnapshotLocation(entry);
}

watch(
  () => [props.activeIndex, props.entries.length] as const,
  async () => {
    await nextTick();
    const activeEl = rail.value?.querySelector<HTMLElement>("[aria-current='location']");
    activeEl?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
  },
  { flush: "post" },
);
</script>

<template>
  <nav
    v-if="entries.length > 1"
    data-reference-breadcrumb
    :aria-label="t('spaces.inspector.reader.referenceTrail')"
    class="flex h-7.5 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider/70 bg-surface-muted/35 px-2.5 select-none"
  >
    <ol
      ref="rail"
      class="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <li
        v-for="(entry, index) in entries"
        :key="`${index}:${entry.nodeId}`"
        class="flex shrink-0 items-center gap-0.5"
      >
        <button
          type="button"
          :aria-current="index === activeIndex ? 'location' : undefined"
          class="inline-flex max-w-44 items-center gap-1 rounded-sm px-1.5 py-0.5 text-caption-sm transition-colors"
          :class="
            index === activeIndex
              ? 'bg-surface-panel font-medium text-fg-primary ring-1 ring-stroke-divider/80'
              : 'text-fg-secondary hover:bg-surface-control hover:text-fg-primary'
          "
          :title="entryLocation(entry) ? `${entryTitle(entry)} · ${entryLocation(entry)}` : entryTitle(entry)"
          @click="emit('jump', index)"
        >
          <span
            v-if="entry.citationState === 'stale'"
            class="size-1.5 shrink-0 rounded-full bg-fg-warning"
            aria-hidden="true"
          />
          <span class="truncate">{{ entryTitle(entry) }}</span>
          <span
            v-if="entryLocation(entry)"
            class="max-w-20 shrink-0 truncate font-mono text-[10px] text-fg-tertiary tabular-nums"
          >
            {{ entryLocation(entry) }}
          </span>
        </button>
        <ChevronRight
          v-if="index < entries.length - 1"
          class="size-3 shrink-0 text-fg-tertiary/60"
          :stroke-width="1.65"
          aria-hidden="true"
        />
      </li>
    </ol>

    <span
      class="shrink-0 rounded-sm bg-surface-control/70 px-1.5 py-0.5 font-mono text-[10px] text-fg-tertiary tabular-nums"
    >
      {{ activeIndex + 1 }}/{{ entries.length }}
    </span>
  </nav>
</template>
