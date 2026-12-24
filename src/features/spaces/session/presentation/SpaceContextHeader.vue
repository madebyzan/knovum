<script setup lang="ts">
import {
  ArrowLeft,
  ChevronRight,
  Compass,
  LayoutGrid,
  Maximize2,
  MessageCircle,
  Minimize2,
  X,
} from "@lucide/vue";
import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";

import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import { workspaceSidebarKey } from "../../../../shared/contracts/workspace-sidebar";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import UiSidebarToggleIcon from "../../../../shared/ui/UiSidebarToggleIcon.vue";
import { useSpaceStore } from "../space-store";
import type { SpaceRightSidebarMode } from "../workbench-state";

defineProps<{
  title?: string | undefined;
  subtitle?: string | undefined;
  back?: boolean;
  closable?: boolean;
}>();
const emit = defineEmits<{ back: []; close: [] }>();
const { t } = useI18n();
const spaceStore = useSpaceStore();
const rightSidebar = inject(workspaceRightSidebarKey, undefined);
const leftSidebar = inject(workspaceSidebarKey, undefined);
const expanded = computed(() => rightSidebar?.expanded?.value ?? false);
const leftSidebarPinned = computed(() => leftSidebar?.pinned.value ?? false);
const activeSpaceTitle = computed(() => spaceStore.activeSpace?.title || t("spaces.space.title"));

const sidebarModes = computed(() => [
  { value: "chat" as SpaceRightSidebarMode, title: t("spaces.conversation.title"), icon: MessageCircle },
  {
    value: "browser" as SpaceRightSidebarMode,
    title: t("spaces.publishing.browser.tabTitle"),
    icon: Compass,
  },
]);
</script>

<template>
  <header
    class="workspace-context-header relative flex h-(--knovum-titlebar-height) shrink-0 items-center gap-1.5 border-b bg-surface-panel pr-2.5 select-none"
    :class="[
      expanded ? 'border-stroke-divider/70' : 'border-stroke-divider',
      expanded && !leftSidebarPinned
        ? 'pl-[calc(var(--knovum-titlebar-navigation-padding-start)+6rem)]'
        : 'pl-2.5',
    ]"
  >
    <div data-tauri-drag-region class="absolute inset-0" />
    <div class="workspace-context-header-controls relative z-10 flex min-w-0 flex-1 items-center gap-0.5">
      <template v-if="expanded && rightSidebar?.exitExpand">
        <button
          type="button"
          class="flex h-7 max-w-44 shrink-0 items-center gap-1.5 rounded-md px-2 text-caption font-medium text-fg-secondary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
          :title="t('shell.layout.exitRightSidebarFullscreen')"
          @click="rightSidebar.exitExpand()"
        >
          <LayoutGrid class="size-3.5 shrink-0" :stroke-width="1.6" />
          <span class="truncate">{{ activeSpaceTitle }}</span>
        </button>
        <button
          type="button"
          class="flex size-6 shrink-0 items-center justify-center rounded-md text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :aria-label="t('shell.layout.exitRightSidebarFullscreen')"
          :title="t('shell.layout.exitRightSidebarFullscreen')"
          @click="rightSidebar.exitExpand()"
        >
          <ChevronRight class="size-3.5" :stroke-width="1.7" />
        </button>
      </template>
      <UiIconButton v-if="back" :label="t('common.back')" size="sm" @click="emit('back')">
        <ArrowLeft class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>
      <slot name="leading" />
      <div v-if="title || subtitle" class="min-w-0 flex-1">
        <h2 v-if="title" class="truncate text-title-sm font-semibold tracking-title">{{ title }}</h2>
        <p v-if="subtitle" class="mt-0.5 truncate text-caption-sm text-fg-tertiary">{{ subtitle }}</p>
      </div>
    </div>
    <div class="workspace-context-header-controls relative z-10 flex shrink-0 items-center gap-1">
      <slot name="actions" />
      <UiSegmentedControl
        v-model="spaceStore.rightSidebarMode"
        :options="sidebarModes"
        icon-only
        :aria-label="t('spaces.publishing.title')"
      />
      <span v-if="rightSidebar" aria-hidden="true" class="mx-0.5 h-3.5 w-px shrink-0 bg-stroke-divider" />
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
        :label="t('shell.layout.toggleRightSidebar')"
        aria-controls="spaces-right-sidebar"
        aria-expanded="true"
        shortcut="$mod+Shift+B"
        size="sm"
        @click="rightSidebar.close()"
      >
        <UiSidebarToggleIcon class="size-4" side="right" :open="true" />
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
