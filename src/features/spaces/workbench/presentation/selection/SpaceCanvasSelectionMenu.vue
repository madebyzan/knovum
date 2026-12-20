<script setup lang="ts">
import {
  Copy,
  CornerDownRight,
  FileText,
  Focus,
  GitBranch,
  Group,
  LockKeyhole,
  MoreHorizontal,
  Network,
  SquareDashed,
  Trash2,
  Ungroup,
  UnlockKeyhole,
} from "@lucide/vue";
import { ToolbarButton } from "reka-ui";
import { useI18n } from "vue-i18n";

import { getHostPlatform as platform } from "../../../../../foundation/desktop/host-platform";
import { SUBMENU_CONTENT_CLASSES } from "../../../../../shared/ui/ui-classes";
import UiDropdownMenu from "../../../../../shared/ui/UiDropdownMenu.vue";
import UiDropdownMenuItem from "../../../../../shared/ui/UiDropdownMenuItem.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import UiKbd from "../../../../../shared/ui/UiKbd.vue";
import UiSeparator from "../../../../../shared/ui/UiSeparator.vue";
import { SPACE_COMMAND_SHORTCUTS } from "../../../model/space-command-shortcuts";
import SpaceCanvasArrangeMenu from "./SpaceCanvasArrangeMenu.vue";
import SpaceCanvasLayerMenu from "./SpaceCanvasLayerMenu.vue";
import SpaceCanvasParentMenu from "./SpaceCanvasParentMenu.vue";
import SpaceSelectionMoveMenu from "./SpaceSelectionMoveMenu.vue";
import type { useCanvasSelectionActions } from "./use-canvas-selection-actions";

defineProps<{
  actions: ReturnType<typeof useCanvasSelectionActions>;
  nodeToolsVisible?: boolean;
  /** Section bar renders fit/collapse/focus directly, so only section dissolve stays here. */
  sectionBar?: boolean;
  /** Multi-selection bar renders tidy/align directly, so omit the duplicate arrange submenu. */
  arrangeOnBar?: boolean;
}>();
const { t } = useI18n();
const MENU_ITEM_CLASS =
  "flex h-interaction cursor-default items-center gap-2 rounded-md px-2 text-label text-fg-primary outline-none data-[highlighted]:bg-surface-control-hover data-[disabled]:opacity-40";
const submenu = SUBMENU_CONTENT_CLASSES;
const deleteShortcut = platform() === "macos" ? "Backspace" : "Delete";
</script>

<template>
  <UiDropdownMenu side="top" align="center" :side-offset="6" class="min-w-48">
    <template #trigger>
      <ToolbarButton as-child>
        <UiIconButton :label="t('common.more')">
          <MoreHorizontal class="size-4.5" :stroke-width="1.6" />
        </UiIconButton>
      </ToolbarButton>
    </template>
    <template v-if="$slots['node-tools'] && nodeToolsVisible">
      <slot name="node-tools" />
      <UiSeparator class="my-1" />
    </template>
    <template v-if="actions.state.value.structureNodeIds.length === 1">
      <SpaceSelectionMoveMenu
        submenu
        :disabled="!actions.editorProtection.canTransfer.value"
        @move="actions.moveToSpace"
      />
      <UiDropdownMenuItem v-if="actions.state.value.canCreateGroup" @select="actions.createGroup">
        <Group class="size-3.5" />{{ t("spaces.canvas.groups.create") }}
      </UiDropdownMenuItem>
      <UiDropdownMenuItem v-if="actions.state.value.canCreateSection" @select="actions.createSection">
        <SquareDashed class="size-3.5" />{{ t("spaces.canvas.sections.create") }}
      </UiDropdownMenuItem>
      <template v-if="actions.selectedNodes.value.length === 1 && !actions.state.value.section">
        <UiDropdownMenuItem data-testid="canvas-branch-child" @select="actions.addBranch('child')">
          <CornerDownRight class="size-3.5" />{{ t("spaces.treeProjection.canvas.addChildBranch") }}
          <UiKbd shortcut="Tab" class="ml-auto" />
        </UiDropdownMenuItem>
        <UiDropdownMenuItem data-testid="canvas-branch-sibling" @select="actions.addBranch('sibling')">
          <GitBranch class="size-3.5" />{{ t("spaces.treeProjection.canvas.addSiblingBranch") }}
          <UiKbd shortcut="Shift+Enter" class="ml-auto" />
        </UiDropdownMenuItem>
        <UiDropdownMenuItem data-testid="canvas-inspect-lineage" @select="actions.openLineage">
          <Network class="size-3.5" />{{ t("spaces.treeProjection.lineage.inspect") }}
        </UiDropdownMenuItem>
        <UiDropdownMenuItem data-testid="canvas-weave-markdown" @select="actions.weaveToMarkdown">
          <FileText class="size-3.5" />{{ t("spaces.treeProjection.canvas.weaveToMarkdown") }}
        </UiDropdownMenuItem>
      </template>
      <UiSeparator class="my-1" />
    </template>
    <template v-if="actions.state.value.structureNodeIds.length">
      <UiDropdownMenuItem @select="actions.duplicate">
        <Copy class="size-3.5" />{{ t("common.duplicate") }}
        <UiKbd shortcut="$mod+D" class="ml-auto" />
      </UiDropdownMenuItem>
      <UiDropdownMenuItem v-if="actions.state.value.canDissolveGroup" @select="actions.dissolveGroup">
        <Ungroup class="size-3.5" />{{ t("spaces.canvas.groups.ungroup") }}
        <UiKbd shortcut="$mod+Shift+G" class="ml-auto" />
      </UiDropdownMenuItem>
      <template v-if="actions.state.value.section">
        <template v-if="!sectionBar">
          <UiDropdownMenuItem :disabled="!actions.state.value.canFitSection" @select="actions.fitSection">{{
            t("spaces.canvas.sections.fitToContents")
          }}</UiDropdownMenuItem>
          <UiDropdownMenuItem @select="actions.toggleSectionCollapsed">
            {{
              t(
                actions.state.value.section.collapsed
                  ? "spaces.canvas.sections.expand"
                  : "spaces.canvas.sections.collapse",
              )
            }}
          </UiDropdownMenuItem>
        </template>
        <UiDropdownMenuItem
          :disabled="!actions.state.value.canEditSection"
          @select="actions.dissolveSection"
          >{{ t("spaces.canvas.sections.removeOnly") }}</UiDropdownMenuItem
        >
      </template>
      <UiDropdownMenuItem v-if="actions.focusIntent.value && !sectionBar" @select="actions.focus">
        <Focus class="size-3.5" />{{
          t(
            actions.focusIntent.value === "connections"
              ? "spaces.scenes.focus.connections"
              : "spaces.scenes.focus.selection",
          )
        }}
      </UiDropdownMenuItem>
      <SpaceCanvasArrangeMenu
        v-if="!arrangeOnBar"
        :availability="actions.state.value.arrangement"
        :row-class="MENU_ITEM_CLASS"
        :submenu-class="submenu"
        @align="actions.align"
        @auto-layout="actions.autoLayout"
        @distribute="actions.distribute"
      />
      <SpaceCanvasLayerMenu :row-class="MENU_ITEM_CLASS" :submenu-class="submenu" @move="actions.moveLayer" />
      <SpaceCanvasParentMenu
        :row-class="MENU_ITEM_CLASS"
        :submenu-class="submenu"
        :targets="actions.parentTargets.value"
        @reparent="actions.reparent"
      />
      <UiSeparator class="my-1" />
    </template>
    <UiDropdownMenuItem
      v-if="actions.state.value.structureNodeIds.length"
      :disabled="!actions.state.value.canToggleLock"
      @select="actions.toggleLock"
    >
      <UnlockKeyhole v-if="actions.state.value.allLocked" class="size-3.5" />
      <LockKeyhole v-else class="size-3.5" />
      {{ t(actions.state.value.allLocked ? "spaces.canvas.unlock" : "spaces.canvas.lock") }}
      <UiKbd :shortcut="SPACE_COMMAND_SHORTCUTS.lockSelection" class="ml-auto" />
    </UiDropdownMenuItem>
    <UiDropdownMenuItem
      v-if="actions.editorProtection.tabs.value.length"
      @select="actions.editorProtection.goToEditor"
    >
      {{ t("spaces.editor.tabs.goToEditor") }}
    </UiDropdownMenuItem>
    <p v-if="!actions.editorProtection.canRemove.value" class="px-2 py-1 text-caption text-fg-secondary">
      {{ t("spaces.editor.tabs.protected") }}
    </p>
    <UiDropdownMenuItem
      destructive
      :disabled="!actions.editorProtection.canRemove.value"
      @select="actions.remove"
    >
      <Trash2 class="size-3.5" />{{ t("spaces.canvas.selection.delete") }}
      <UiKbd :shortcut="deleteShortcut" class="ml-auto" />
    </UiDropdownMenuItem>
  </UiDropdownMenu>
</template>
