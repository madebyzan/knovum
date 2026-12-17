<script setup lang="ts">
import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";

defineProps<{
  workspace: WorkspaceDefinition;
}>();
</script>

<template>
  <aside class="flex h-full min-w-0 flex-col overflow-hidden material-navigation">
    <!--
      Pure titlebar drag spacer: window navigation controls live in a single window-pinned
      cluster in WorkspaceLayout so icons never slide across macOS traffic lights.
    -->
    <header class="workspace-column-header relative h-(--knovum-titlebar-height) shrink-0">
      <div data-tauri-drag-region class="absolute inset-0" />
    </header>
    <div class="min-h-0 flex-1">
      <component :is="workspace.sidebar" />
    </div>
  </aside>
</template>
