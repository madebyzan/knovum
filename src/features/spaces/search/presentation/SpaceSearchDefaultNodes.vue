<script setup lang="ts">
import { CornerDownLeft } from "@lucide/vue";
import { ListboxItem } from "reka-ui";
import { useI18n } from "vue-i18n";

import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { resolveNodeSubtitle } from "../search-preview-context";
import SpaceSearchNodeThumbnail from "./SpaceSearchNodeThumbnail.vue";

defineProps<{
  nodes: readonly SpaceCanvasNode[];
  resolveThumbnail: (spaceId: string | undefined, nodeId: string) => string | undefined;
  highlightedKey?: string | null | undefined;
}>();

const emit = defineEmits<{ select: [nodeId: string] }>();
const { t } = useI18n();
</script>

<template>
  <div class="flex items-center justify-between px-2.5 pt-1 pb-1.5">
    <span class="text-caption-sm font-medium tracking-label-uppercase text-fg-tertiary uppercase">
      {{ t("spaces.search.find.defaultTitle") }}
    </span>
    <span class="text-caption-sm text-fg-tertiary tabular-nums">{{ nodes.length }}</span>
  </div>
  <ListboxItem
    v-for="node in nodes"
    :key="node.id"
    :value="`node:${node.id}`"
    :text-value="node.data.title"
    :data-active="highlightedKey === `node:${node.id}` || undefined"
    class="group flex min-h-(--knovum-command-palette-item-height) w-full min-w-0 cursor-default items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-100 ease-standard outline-none data-[active=true]:bg-(--knovum-sidebar-item-bg-selected)"
    @select="emit('select', node.id)"
  >
    <SpaceSearchNodeThumbnail :node-kind="node.data.kind" :src="resolveThumbnail(undefined, node.id)" />
    <span class="min-w-0 flex-1">
      <strong class="block truncate text-label font-medium text-fg-primary">{{ node.data.title }}</strong>
      <span class="mt-0.5 block truncate text-caption text-fg-tertiary">
        {{ resolveNodeSubtitle(node.data) ?? t("spaces.search.find.defaultContentLabel") }}
      </span>
    </span>
    <CornerDownLeft
      class="size-3.5 shrink-0 text-fg-tertiary opacity-0 transition-opacity duration-100 ease-standard group-data-[active=true]:opacity-75"
    />
  </ListboxItem>
</template>
