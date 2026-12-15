<script setup lang="ts">
import { ListboxItem } from "reka-ui";
import { useI18n } from "vue-i18n";

import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";

defineProps<{
  nodes: readonly SpaceCanvasNode[];
  thumbnailByNodeId: ReadonlyMap<string, string>;
}>();

const emit = defineEmits<{ select: [nodeId: string] }>();
const { t } = useI18n();
</script>

<template>
  <p
    class="px-2.5 py-1 text-caption-sm font-medium tracking-label-uppercase text-fg-tertiary uppercase"
  >
    {{ t("spaces.search.find.defaultTitle") }}
  </p>
  <ListboxItem
    v-for="node in nodes"
    :key="node.id"
    :value="`node:${node.id}`"
    :text-value="node.data.title"
    class="flex min-h-(--knovum-command-palette-item-height) w-full cursor-default items-center gap-2.5 rounded-md px-2.5 py-2 text-left outline-none data-highlighted:bg-(--knovum-sidebar-item-bg-selected)"
    @select="emit('select', node.id)"
  >
    <span
      class="grid size-8 shrink-0 place-items-center overflow-hidden rounded-md border border-stroke-divider bg-surface-control text-fg-secondary"
    >
      <img
        v-if="thumbnailByNodeId.get(node.id)"
        :src="thumbnailByNodeId.get(node.id)"
        alt=""
        loading="lazy"
        class="size-full object-cover"
      />
      <component :is="nodeIcon(node.data.kind)" v-else class="size-3.5" />
    </span>
    <span class="min-w-0 flex-1">
      <strong class="block truncate text-label font-medium">{{ node.data.title }}</strong>
      <span class="block truncate text-caption text-fg-tertiary">
        {{
          ("fileName" in node.data && node.data.fileName) ||
          ("siteName" in node.data && node.data.siteName) ||
          t("spaces.search.find.defaultContentLabel")
        }}
      </span>
    </span>
  </ListboxItem>
</template>
