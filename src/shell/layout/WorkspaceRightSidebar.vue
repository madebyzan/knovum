<script setup lang="ts">
import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";

withDefaults(
  defineProps<{
    workspace: WorkspaceDefinition;
    expanded?: boolean;
  }>(),
  { expanded: false },
);
</script>

<template>
  <!--
    When docked, fixed at its own width and anchored to the slot's leading edge so it rides smoothly
    in/out on the single panel clock without ever reflowing its inner conversation list or composer.
    When expanded to fullscreen focus mode, fills 100% of the workspace width.
  -->
  <div
    class="absolute inset-y-0 left-0"
    :class="expanded ? 'w-full' : 'w-(--workspace-right-sidebar-width)'"
  >
    <div class="relative h-full min-h-0 w-full overflow-hidden bg-surface-panel select-none">
      <component :is="workspace.rightSidebar" />
    </div>
  </div>
</template>
