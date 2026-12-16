<script setup lang="ts">
import { CornerDownLeft, Group, LayoutPanelTop } from "@lucide/vue";
import { ListboxItem } from "reka-ui";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { searchMatchKey, type StructureSearchMatch } from "../search-match";

const props = defineProps<{
  match: StructureSearchMatch;
  active?: boolean | undefined;
}>();

const emit = defineEmits<{
  select: [match: StructureSearchMatch];
  highlight: [key: string];
}>();

const { t } = useI18n();
const itemKey = computed(() => searchMatchKey(props.match));
const kindLabel = computed(() =>
  props.match.nodeKind === "section" ? t("spaces.canvas.kinds.section") : t("spaces.canvas.kinds.group"),
);
const textValue = computed(() =>
  props.match.spaceTitle ? `${props.match.title} ${props.match.spaceTitle}` : props.match.title,
);
</script>

<template>
  <ListboxItem
    :value="itemKey"
    :text-value="textValue"
    :data-active="active || undefined"
    data-testid="search-structure-match"
    class="group flex min-h-(--knovum-command-palette-item-height) w-full min-w-0 cursor-default items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-100 ease-standard outline-none data-highlighted:bg-(--knovum-sidebar-item-bg-selected) data-[active=true]:bg-(--knovum-sidebar-item-bg-selected)"
    @select="emit('select', match)"
    @pointerenter="emit('highlight', itemKey)"
  >
    <span
      class="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-control/80 text-fg-secondary ring-1 ring-stroke-divider ring-inset"
    >
      <LayoutPanelTop v-if="match.nodeKind === 'section'" class="size-4" />
      <Group v-else class="size-4" />
    </span>
    <span class="min-w-0 flex-1">
      <span class="flex min-w-0 items-center gap-2">
        <strong class="min-w-0 flex-1 truncate text-label font-medium text-fg-primary">
          {{ match.title }}
        </strong>
        <span class="shrink-0 text-caption-sm text-fg-tertiary">{{ kindLabel }}</span>
      </span>
      <span v-if="match.spaceTitle" class="mt-0.5 block truncate text-caption-sm text-fg-tertiary">
        {{ match.spaceTitle }}
      </span>
    </span>
    <CornerDownLeft
      class="size-3.5 shrink-0 text-fg-tertiary opacity-0 transition-opacity duration-100 ease-standard group-data-highlighted:opacity-75 group-data-[active=true]:opacity-75"
    />
  </ListboxItem>
</template>
