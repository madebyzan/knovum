<script setup lang="ts">
import { FileText, Film, LayoutDashboard, X } from "@lucide/vue";
import { useTimeoutFn } from "@vueuse/core";
import { TabsTrigger } from "reka-ui";
import { shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import PublishIcon from "../../../../shared/ui/icons/PublishIcon.vue";
import type { WorkbenchTabView } from "./use-workbench-tab-views";

const LOADING_REVEAL_DELAY_MS = 80;

const props = defineProps<{ view: WorkbenchTabView }>();
const emit = defineEmits<{ activate: []; close: []; contextMenu: [] }>();
const { t } = useI18n();
const ICONS = { space: LayoutDashboard, document: FileText, publish: PublishIcon, video: Film };

const showLoadingIndicator = shallowRef(false);
const revealLoading = useTimeoutFn(
  () => {
    if (props.view.loading) showLoadingIndicator.value = true;
  },
  LOADING_REVEAL_DELAY_MS,
  { immediate: false },
);

watch(
  () => props.view.loading,
  (loading) => {
    revealLoading.stop();
    if (loading) revealLoading.start();
    else showLoadingIndicator.value = false;
  },
  { immediate: true },
);

function handlePrimaryPointerDown(event: PointerEvent) {
  if (event.button !== 0 || event.ctrlKey || props.view.active) return;
  emit("activate");
}
</script>

<template>
  <div
    :data-tab-id="props.view.id"
    :data-active="props.view.active"
    class="group relative flex h-(--knovum-control-height-sm) w-55 min-w-32 shrink items-center overflow-hidden rounded-lg bg-transparent text-label text-fg-tertiary transition-[background-color,color,box-shadow] duration-120 ease-standard hover:bg-surface-control/60 hover:text-fg-primary data-[active=true]:bg-surface-raised data-[active=true]:font-medium data-[active=true]:text-fg-primary data-[active=true]:shadow-xs data-[active=true]:ring-1 data-[active=true]:ring-stroke-default/70 data-[active=true]:ring-inset data-[active=true]:hover:bg-surface-raised"
    @auxclick.middle.prevent="props.view.canClose && emit('close')"
    @contextmenu.prevent="emit('contextMenu')"
    @keydown.shift.f10.prevent="emit('contextMenu')"
  >
    <TabsTrigger
      :value="props.view.id"
      class="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md px-3 text-left outline-none focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-stroke-focus"
      @pointerdown.left="handlePrimaryPointerDown"
    >
      <component :is="ICONS[props.view.kind]" class="size-3.5 shrink-0" :stroke-width="1.6" />
      <span class="truncate">{{ props.view.title }}</span>
    </TabsTrigger>
    <!-- The close button keeps a reserved slot, so the label never re-truncates on hover. -->
    <div class="relative mr-1.5 size-4 shrink-0">
      <button
        v-if="props.view.canClose"
        type="button"
        :aria-label="t('spaces.space.tabs.closeNamed', { title: props.view.title })"
        class="absolute inset-0 grid place-items-center rounded text-fg-tertiary opacity-0 transition-colors duration-120 group-hover:opacity-100 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:opacity-100"
        @click.stop="emit('close')"
      >
        <X class="size-3" :stroke-width="1.75" />
      </button>
    </div>
    <div
      v-if="showLoadingIndicator"
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-2 bottom-0 h-[1.5px] overflow-hidden rounded-full bg-fg-accent/15"
    >
      <span
        class="tab-load-shimmer block h-full w-1/2 rounded-full bg-fg-accent/70 motion-reduce:w-full motion-reduce:animate-none"
      />
    </div>
  </div>
</template>

<style scoped>
.tab-load-shimmer {
  animation: tab-load-shimmer 1.1s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

@keyframes tab-load-shimmer {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(200%);
  }
}
</style>
