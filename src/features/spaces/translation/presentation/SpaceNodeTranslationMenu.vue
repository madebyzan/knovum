<script setup lang="ts">
import { ChevronRight, Languages } from "@lucide/vue";
import { DropdownMenuPortal, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from "reka-ui";
import { shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { SUBMENU_CONTENT_CLASSES } from "../../../../shared/ui/ui-classes";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import {
  NODE_ACTION_LABEL_CLASS,
  nodeActionLabelState,
} from "../../canvas/host/presentation/selection/node-action-label";
import SpaceCanvasMenuTrigger from "../../canvas/host/presentation/SpaceCanvasMenuTrigger.vue";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import SpaceNodeTranslationPopoverBody from "./SpaceNodeTranslationPopoverBody.vue";
import SpaceNodeTranslationSubmenuBody from "./SpaceNodeTranslationSubmenuBody.vue";

/**
 * Single-step language picker for translating a document node into a linked copy in its original
 * format. Keeps its trigger completely zero-cost until opened: popover and submenu bodies mount
 * lazily inside their portals so node selection never triggers language detection or target queries.
 */
defineProps<{
  node: SpaceCanvasNode;
  compact?: boolean | undefined;
  submenu?: boolean | undefined;
}>();

const { t } = useI18n();
const open = shallowRef(false);
</script>

<template>
  <DropdownMenuSub v-if="submenu">
    <DropdownMenuSubTrigger
      class="flex h-interaction cursor-default items-center gap-2 rounded-md px-2 text-label text-fg-primary outline-none data-[highlighted]:bg-surface-control-hover"
    >
      <Languages class="size-3.5 shrink-0" :stroke-width="1.65" />
      <span class="min-w-0 flex-1">{{ t("spaces.translation.action") }}</span>
      <ChevronRight class="size-3 text-fg-tertiary" />
    </DropdownMenuSubTrigger>
    <DropdownMenuPortal>
      <DropdownMenuSubContent
        :side-offset="4"
        :align-offset="-4"
        :class="[SUBMENU_CONTENT_CLASSES, 'w-76 p-1.5']"
      >
        <SpaceNodeTranslationSubmenuBody :node="node" />
      </DropdownMenuSubContent>
    </DropdownMenuPortal>
  </DropdownMenuSub>

  <UiPopover v-else v-model:open="open" side="bottom" align="start" class="w-76 p-1">
    <template #trigger>
      <SpaceCanvasMenuTrigger :label="t('spaces.translation.action')">
        <Languages class="size-4 shrink-0" :stroke-width="1.6" />
        <span :class="[NODE_ACTION_LABEL_CLASS, nodeActionLabelState(compact ? 'compact' : 'expanded')]">{{
          t("spaces.translation.action")
        }}</span>
      </SpaceCanvasMenuTrigger>
    </template>
    <SpaceNodeTranslationPopoverBody :node="node" @close="open = false" />
  </UiPopover>
</template>
