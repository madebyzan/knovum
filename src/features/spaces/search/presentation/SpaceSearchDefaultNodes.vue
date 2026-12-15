<script setup lang="ts">
import { CornerDownLeft } from "@lucide/vue";
import { ListboxItem } from "reka-ui";
import { useI18n } from "vue-i18n";

import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";

defineProps<{
  nodes: readonly SpaceCanvasNode[];
  thumbnailByNodeId: ReadonlyMap<string, string>;
  highlightedKey?: string | null | undefined;
}>();

const emit = defineEmits<{
  select: [nodeId: string];
  highlight: [key: string];
}>();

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
    class="group flex min-h-(--knovum-command-palette-item-height) w-full cursor-default items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-100 ease-standard outline-none data-highlighted:bg-(--knovum-sidebar-item-bg-selected) data-[active=true]:bg-(--knovum-sidebar-item-bg-selected)"
    @select="emit('select', node.id)"
    @pointermove="emit('highlight', `node:${node.id}`)"
  >
    <span
      class="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg text-fg-secondary"
      :class="
        thumbnailByNodeId.get(node.id)
          ? 'bg-surface-muted ring-1 ring-stroke-default ring-inset'
          : 'bg-surface-control/80 ring-1 ring-stroke-divider ring-inset'
      "
    >
      <img
        v-if="thumbnailByNodeId.get(node.id)"
        :src="thumbnailByNodeId.get(node.id)"
        alt=""
        loading="lazy"
        class="size-full object-cover"
      />
      <component :is="nodeIcon(node.data.kind)" v-else class="size-4" />
    </span>
    <span class="min-w-0 flex-1">
      <strong class="block truncate text-label font-medium text-fg-primary">{{ node.data.title }}</strong>
      <span class="mt-0.5 block truncate text-caption text-fg-tertiary">
        {{
          ("fileName" in node.data && node.data.fileName) ||
          ("siteName" in node.data && node.data.siteName) ||
          t("spaces.search.find.defaultContentLabel")
        }}
      </span>
    </span>
    <CornerDownLeft
      class="size-3.5 shrink-0 text-fg-tertiary opacity-0 transition-opacity duration-100 ease-standard group-data-highlighted:opacity-75 group-data-[active=true]:opacity-75"
    />
  </ListboxItem>
</template>
