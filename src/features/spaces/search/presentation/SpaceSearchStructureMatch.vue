<script setup lang="ts">
import { Group, LayoutPanelTop } from "@lucide/vue";
import { ListboxItem } from "reka-ui";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { searchMatchKey, type StructureSearchMatch } from "../search-match";

const props = defineProps<{
  match: StructureSearchMatch;
}>();

const emit = defineEmits<{
  select: [match: StructureSearchMatch];
  highlight: [key: string];
}>();

const { t } = useI18n();
const itemKey = computed(() => searchMatchKey(props.match));
const kindLabel = computed(() =>
  props.match.nodeKind === "section"
    ? t("spaces.canvas.kinds.section")
    : t("spaces.canvas.kinds.group"),
);
const subtitle = computed(() =>
  props.match.spaceTitle ? `${props.match.spaceTitle} · ${kindLabel.value}` : kindLabel.value,
);
const textValue = computed(() =>
  props.match.spaceTitle ? `${props.match.title} ${props.match.spaceTitle}` : props.match.title,
);
</script>

<template>
  <ListboxItem
    :value="itemKey"
    :text-value="textValue"
    data-testid="search-structure-match"
    class="flex min-h-(--knovum-command-palette-item-height) w-full cursor-default items-center gap-2.5 rounded-md px-2.5 py-2 text-left outline-none data-highlighted:bg-(--knovum-sidebar-item-bg-selected)"
    @select="emit('select', match)"
    @pointermove="emit('highlight', itemKey)"
  >
    <span
      class="grid size-8 shrink-0 place-items-center rounded-md border border-stroke-divider bg-surface-control text-fg-secondary"
    >
      <LayoutPanelTop v-if="match.nodeKind === 'section'" class="size-3.5" />
      <Group v-else class="size-3.5" />
    </span>
    <span class="min-w-0 flex-1">
      <strong class="block truncate text-label font-medium text-fg-primary">{{ match.title }}</strong>
      <span class="block truncate text-caption-sm text-fg-tertiary">{{ subtitle }}</span>
    </span>
  </ListboxItem>
</template>
