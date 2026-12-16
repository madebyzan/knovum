<script setup lang="ts">
import { computed, useTemplateRef, watch } from "vue";

import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";
import UiIconButton from "../../shared/ui/UiIconButton.vue";
import UiPanelToggleIcon from "../../shared/ui/UiPanelToggleIcon.vue";
import TaskCenter from "../tasks/TaskCenter.vue";
import WorkspaceUpdateIndicator from "../updates/WorkspaceUpdateIndicator.vue";
import type { WorkspaceEdges } from "./use-workspace-edges";
import WorkspaceNavigationControls from "./WorkspaceNavigationControls.vue";

const props = defineProps<{
  workspace: WorkspaceDefinition;
  sidebarPinned: boolean;
  rightSidebarOpen: boolean;
  edges: WorkspaceEdges;
}>();

const emit = defineEmits<{
  "toggle-sidebar": [];
  "toggle-right-sidebar": [];
  "preview-sidebar": [];
  "cancel-sidebar-preview": [];
  "open-settings": [pane?: string];
  "right-topbar-slot": [element: HTMLElement | null];
}>();

const leadingActive = computed(() => props.edges.leading > 0);
const trailingActive = computed(() => props.edges.trailing > 0);

/**
 * Three-column independent topbar aligned pixel-for-pixel to the single panel clock (`edges`):
 * - Column 1 (Leading): matches `edges.leading` (never narrower than the traffic-light + nav cluster)
 *   and carries the sidebar's `material-navigation` surface so the left sidebar reads as one full-height column.
 * - Column 2 (Center): `minmax(0, 1fr)` on `bg-surface-canvas` with bottom hairline, hosting workspace tabs.
 * - Column 3 (Trailing): matches `edges.trailing` on `bg-surface-panel` when open (hosting both the right
 *   sidebar's header actions via slot and global window utilities in a single 40px row), or collapses to `auto`
 *   on `bg-surface-canvas` when closed so center tabs expand across the full width.
 */
const toolbarColumns = computed(
  () =>
    `minmax(auto, ${props.edges.leading}px) minmax(0, 1fr) ${props.edges.trailing > 0 ? `${props.edges.trailing}px` : "auto"}`,
);

const rightTopbarSlotEl = useTemplateRef<HTMLElement>("rightTopbarSlotEl");
watch(
  [rightTopbarSlotEl, () => props.rightSidebarOpen],
  ([el, open]) => {
    emit("right-topbar-slot", open ? el : null);
  },
  { immediate: true, flush: "post" },
);
</script>

<template>
  <header
    class="@container relative h-(--knovum-titlebar-height) shrink-0 bg-surface-canvas [container-name:workspace-toolbar]"
  >
    <div data-tauri-drag-region class="absolute inset-0" />
    <div
      class="workspace-toolbar-content relative grid h-full"
      :style="{ gridTemplateColumns: toolbarColumns }"
    >
      <!-- Column 1: Left sidebar topbar (continuous full-height column when pinned) -->
      <div
        class="flex min-w-max items-center gap-1 pr-2 pl-(--knovum-titlebar-navigation-padding-start)"
        :class="
          leadingActive
            ? 'material-navigation border-r border-(--knovum-window-border-color)'
            : 'border-b border-(--knovum-window-border-color) bg-surface-canvas'
        "
      >
        <WorkspaceNavigationControls
          :sidebar-pinned="sidebarPinned"
          @toggle-sidebar="emit('toggle-sidebar')"
          @preview-sidebar="emit('preview-sidebar')"
          @cancel-sidebar-preview="emit('cancel-sidebar-preview')"
        />
        <component :is="workspace.toolbarLeading" class="ml-auto shrink-0" />
      </div>

      <!-- Column 2: Center content topbar (tabs & workspace actions) -->
      <div
        class="flex min-w-0 items-center border-b border-(--knovum-window-border-color) bg-surface-canvas pr-2"
        :class="leadingActive ? 'pl-2' : 'pl-0'"
      >
        <component :is="workspace.toolbar" class="min-w-0 flex-1" />
      </div>

      <!-- Column 3: Right sidebar topbar (unified header + window utilities when open, compact utilities when closed) -->
      <div
        class="z-10 col-start-3 row-start-1 flex min-w-0 items-center gap-1 overflow-hidden border-b border-(--knovum-window-border-color) pr-2.5"
        :class="
          trailingActive
            ? 'border-l border-l-(--knovum-window-border-color) bg-surface-panel pl-3'
            : 'justify-self-end bg-surface-canvas pl-3'
        "
      >
        <div
          v-show="trailingActive"
          ref="rightTopbarSlotEl"
          class="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden"
        />
        <div class="flex shrink-0 items-center gap-1">
          <WorkspaceUpdateIndicator @open-settings="emit('open-settings', 'about')" />
          <TaskCenter :current-scope="workspace.currentScope?.value" />
          <UiIconButton
            v-if="workspace.rightSidebarAvailable.value"
            id="workspace-right-sidebar-toggle"
            :label="$t('shell.layout.toggleRightSidebar')"
            aria-controls="spaces-right-sidebar"
            :aria-expanded="rightSidebarOpen"
            shortcut="$mod+Shift+B"
            size="md"
            @click="emit('toggle-right-sidebar')"
          >
            <UiPanelToggleIcon class="size-4.5" side="right" :open="rightSidebarOpen" />
          </UiIconButton>
        </div>
      </div>
    </div>
  </header>
</template>

<style scoped>
.workspace-toolbar-content {
  pointer-events: none;
}
.workspace-toolbar-content :deep(button),
.workspace-toolbar-content :deep(input),
.workspace-toolbar-content :deep(select),
.workspace-toolbar-content :deep(textarea),
.workspace-toolbar-content :deep(a) {
  pointer-events: auto;
}
</style>
