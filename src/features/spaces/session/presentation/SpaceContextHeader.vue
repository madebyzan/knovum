<script setup lang="ts">
import { ArrowLeft, Maximize2, Minimize2, X } from "@lucide/vue";
import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";

import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPanelToggleIcon from "../../../../shared/ui/UiPanelToggleIcon.vue";

defineProps<{
  title?: string | undefined;
  subtitle?: string | undefined;
  back?: boolean;
  closable?: boolean;
}>();
const emit = defineEmits<{ back: []; close: [] }>();
const { t } = useI18n();
const rightSidebar = inject(workspaceRightSidebarKey, undefined);
const expanded = computed(() => rightSidebar?.expanded?.value ?? false);
</script>

<template>
  <header
    class="workspace-context-header relative flex h-(--knovum-titlebar-height) shrink-0 items-center gap-1.5 border-b border-(--knovum-window-border-color) bg-surface-panel pr-2.5 select-none"
    :class="expanded ? 'pl-(--knovum-titlebar-navigation-padding-start)' : 'pl-2.5'"
  >
    <div data-tauri-drag-region class="absolute inset-0" />
    <div class="workspace-context-header-controls relative z-10 flex min-w-0 flex-1 items-center gap-1.5">
      <UiIconButton v-if="back" :label="t('common.back')" size="sm" @click="emit('back')">
        <ArrowLeft class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>
      <slot name="leading" />
      <div v-if="title || subtitle" class="min-w-0 flex-1">
        <h2 v-if="title" class="truncate text-title-sm font-semibold tracking-title">{{ title }}</h2>
        <p v-if="subtitle" class="mt-0.5 truncate text-caption-sm text-fg-tertiary">{{ subtitle }}</p>
      </div>
    </div>
    <div class="workspace-context-header-controls relative z-10 flex shrink-0 items-center gap-0.5">
      <slot name="actions" />
      <template v-if="rightSidebar?.toggleExpand">
        <UiButton
          v-if="expanded"
          size="sm"
          variant="secondary"
          class="ml-1 gap-1.5 rounded-full px-2.5"
          @click="rightSidebar.exitExpand?.()"
        >
          <Minimize2 class="size-3.5" :stroke-width="1.6" />
          {{ t("shell.layout.exitRightSidebarFullscreen") }}
        </UiButton>
        <UiIconButton
          v-else
          :label="t('shell.layout.expandRightSidebar')"
          size="sm"
          tooltip
          @click="rightSidebar.toggleExpand()"
        >
          <Maximize2 class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
      </template>
      <UiIconButton
        v-if="rightSidebar && !expanded"
        id="workspace-right-sidebar-toggle"
        :label="t('shell.layout.toggleRightSidebar')"
        aria-controls="spaces-right-sidebar"
        aria-expanded="true"
        shortcut="$mod+Shift+B"
        size="sm"
        @click="rightSidebar.close()"
      >
        <UiPanelToggleIcon class="size-4" side="right" :open="true" />
      </UiIconButton>
      <UiIconButton v-if="closable" :label="t('common.close')" size="sm" @click="emit('close')">
        <X class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>
    </div>
  </header>
</template>

<style scoped>
.workspace-context-header-controls {
  pointer-events: none;
}
.workspace-context-header-controls :deep(button),
.workspace-context-header-controls :deep(input),
.workspace-context-header-controls :deep(select),
.workspace-context-header-controls :deep(textarea),
.workspace-context-header-controls :deep(a) {
  pointer-events: auto;
}
</style>
