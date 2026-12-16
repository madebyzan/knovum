<script setup lang="ts">
import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";
import WorkspaceNavigationControls from "./WorkspaceNavigationControls.vue";

withDefaults(
  defineProps<{
    workspace: WorkspaceDefinition;
    sidebarPinned?: boolean;
  }>(),
  { sidebarPinned: true },
);
const emit = defineEmits<{
  "toggle-sidebar": [];
  "preview-sidebar": [];
  "cancel-sidebar-preview": [];
}>();
</script>

<template>
  <aside class="flex h-full min-w-0 flex-col overflow-hidden material-navigation">
    <header
      class="workspace-column-header relative flex h-(--knovum-titlebar-height) shrink-0 items-center gap-1 pr-2 pl-(--knovum-titlebar-navigation-padding-start)"
    >
      <div data-tauri-drag-region class="absolute inset-0" />
      <div class="workspace-header-controls relative z-10 flex min-w-0 flex-1 items-center gap-1">
        <WorkspaceNavigationControls
          :sidebar-pinned="sidebarPinned"
          @toggle-sidebar="emit('toggle-sidebar')"
          @preview-sidebar="emit('preview-sidebar')"
          @cancel-sidebar-preview="emit('cancel-sidebar-preview')"
        />
        <component :is="workspace.toolbarLeading" class="ml-auto shrink-0" />
      </div>
    </header>
    <div class="min-h-0 flex-1">
      <component :is="workspace.sidebar" />
    </div>
  </aside>
</template>

<style scoped>
.workspace-header-controls {
  pointer-events: none;
}
.workspace-header-controls :deep(button),
.workspace-header-controls :deep(input),
.workspace-header-controls :deep(a) {
  pointer-events: auto;
}
</style>
