<script setup lang="ts">
import { Check, Folder, Inbox, Layers, Search } from "@lucide/vue";
import { search } from "fast-fuzzy";
import { computed, nextTick, onMounted, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { fuzzySearchThreshold } from "../../../shared/contracts/fuzzy-search-threshold";
import type { QuickCaptureDestination } from "../../../shared/contracts/generated/spaces/QuickCaptureDestination";
import type { SelectedDestination } from "../quick-capture-submission";

interface PickerRow {
  readonly key: string;
  readonly destination: SelectedDestination;
  readonly subtitle?: string;
}

const props = defineProps<{
  destinations: readonly QuickCaptureDestination[];
  selected: SelectedDestination;
}>();

const emit = defineEmits<{
  select: [destination: SelectedDestination];
  close: [];
  dragStart: [];
}>();

const { t } = useI18n();
const searchInputRef = shallowRef<HTMLInputElement | null>(null);
const listRef = shallowRef<HTMLDivElement | null>(null);
const query = shallowRef("");
const activeIndex = shallowRef(0);

const allRows = computed<PickerRow[]>(() =>
  props.destinations.flatMap((space) => {
    const isInbox = space.kind === "inbox";
    const spaceRow: PickerRow = {
      key: `space:${space.spaceId}`,
      destination: {
        spaceId: space.spaceId,
        spaceTitle: space.title,
        isInbox,
        sectionId: null,
        sectionTitle: null,
      },
    };
    const sectionRows: PickerRow[] = space.sections.map((section) => ({
      key: `section:${space.spaceId}:${section.sectionId}`,
      destination: {
        spaceId: space.spaceId,
        spaceTitle: space.title,
        isInbox,
        sectionId: section.sectionId,
        sectionTitle: section.title,
      },
      subtitle: space.title,
    }));
    return [spaceRow, ...sectionRows];
  }),
);

const rows = computed<PickerRow[]>(() => {
  const needle = query.value.trim();
  if (!needle) return allRows.value;
  return search(needle, allRows.value, {
    keySelector: (row) => `${row.destination.sectionTitle ?? ""} ${row.destination.spaceTitle}`,
    threshold: fuzzySearchThreshold(needle, 0.55),
  });
});

function isRowSelected(row: PickerRow): boolean {
  return (
    row.destination.spaceId === props.selected.spaceId &&
    row.destination.sectionId === props.selected.sectionId
  );
}

function scrollActiveIntoView() {
  void nextTick(() => {
    const activeEl = listRef.value?.querySelector<HTMLElement>(
      `[data-picker-index="${activeIndex.value}"]`,
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  });
}

watch(query, () => {
  activeIndex.value = 0;
});

watch(rows, (next) => {
  if (activeIndex.value >= next.length) {
    activeIndex.value = Math.max(0, next.length - 1);
  }
});

watch(activeIndex, scrollActiveIntoView);

function moveSelection(delta: number) {
  const count = rows.value.length;
  if (count === 0) return;
  activeIndex.value = (activeIndex.value + delta + count) % count;
}

function handleKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    moveSelection(1);
    return;
  }
  if (event.key === "ArrowUp") {
    event.preventDefault();
    moveSelection(-1);
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    const target = rows.value[activeIndex.value];
    if (target) emit("select", target.destination);
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    emit("close");
  }
}

onMounted(() => {
  const currentIdx = rows.value.findIndex(isRowSelected);
  if (currentIdx >= 0) activeIndex.value = currentIdx;
  void nextTick(() => {
    searchInputRef.value?.focus();
    scrollActiveIntoView();
  });
});
</script>

<template>
  <div
    data-testid="qc-destination-picker"
    class="flex w-full flex-col bg-surface-raised"
    @keydown="handleKeydown"
  >
    <div
      class="flex h-11 shrink-0 items-center gap-2.5 border-b border-stroke-divider px-4"
      @mousedown.self="emit('dragStart')"
    >
      <Search :stroke-width="1.65" class="size-3.5 shrink-0 text-fg-tertiary" />
      <input
        ref="searchInputRef"
        v-model="query"
        type="text"
        :placeholder="t('quickCapture.picker.searchPlaceholder')"
        class="min-w-0 flex-1 bg-transparent text-body text-fg-primary outline-none placeholder:text-fg-tertiary/80 focus-visible:outline-none"
      />
      <button
        type="button"
        class="inline-flex h-5 items-center rounded px-1.5 font-mono text-[10px] leading-none text-fg-tertiary/70 transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-secondary active:bg-surface-control-pressed"
        @click="emit('close')"
      >
        Esc
      </button>
    </div>

    <div ref="listRef" class="max-h-[248px] overflow-y-auto p-1.5">
      <div
        v-if="rows.length === 0"
        class="px-3 py-6 text-center text-caption text-fg-tertiary"
      >
        {{ t("quickCapture.picker.empty") }}
      </div>

      <button
        v-for="(row, index) in rows"
        :key="row.key"
        :data-picker-index="index"
        type="button"
        class="flex h-8 w-full items-center justify-between gap-2 rounded-md px-2.5 text-left text-caption transition-colors duration-100 ease-standard focus-visible:outline-none"
        :class="
          index === activeIndex
            ? 'bg-surface-control-hover text-fg-primary'
            : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
        "
        @mouseenter="activeIndex = index"
        @click="emit('select', row.destination)"
      >
        <span class="flex min-w-0 items-center gap-2">
          <Inbox
            v-if="row.destination.isInbox && !row.destination.sectionId"
            :stroke-width="1.65"
            class="size-3.5 shrink-0 text-fg-tertiary"
          />
          <Layers
            v-else-if="row.destination.sectionId"
            :stroke-width="1.65"
            class="size-3.5 shrink-0 text-fg-tertiary"
          />
          <Folder v-else :stroke-width="1.65" class="size-3.5 shrink-0 text-fg-tertiary" />
          <span class="truncate font-medium">
            {{ row.destination.sectionTitle ?? row.destination.spaceTitle }}
          </span>
          <span v-if="row.subtitle" class="truncate text-caption-sm text-fg-tertiary">
            {{ row.subtitle }}
          </span>
        </span>
        <Check v-if="isRowSelected(row)" :stroke-width="1.8" class="size-3.5 shrink-0 text-fg-accent" />
      </button>
    </div>

    <div
      class="flex h-8 shrink-0 items-center justify-between border-t border-stroke-divider bg-surface-panel/70 px-3.5 text-[10px] text-fg-tertiary"
      @mousedown.self="emit('dragStart')"
    >
      <span class="flex items-center gap-2 font-mono">
        <span>↑↓</span>
        <span>↵</span>
        <span>Esc</span>
      </span>
      <span class="font-mono tabular-nums">{{ rows.length }}</span>
    </div>
  </div>
</template>
