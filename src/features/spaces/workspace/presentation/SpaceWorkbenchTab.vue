<script setup lang="ts">
import { FileText, Film, LayoutDashboard, Loader2, X } from "@lucide/vue";
import { useTimeoutFn } from "@vueuse/core";
import { TabsTrigger } from "reka-ui";
import { shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { WorkbenchTabView } from "./use-workbench-tab-views";

const SPINNER_DELAY_MS = 80;

const props = defineProps<{ view: WorkbenchTabView }>();
const emit = defineEmits<{ close: []; contextMenu: [] }>();
const { t } = useI18n();
const ICONS = { space: LayoutDashboard, document: FileText, video: Film };

const showLoadingSpinner = shallowRef(false);
const revealSpinner = useTimeoutFn(
  () => {
    if (props.view.loading) showLoadingSpinner.value = true;
  },
  SPINNER_DELAY_MS,
  { immediate: false },
);

watch(
  () => props.view.loading,
  (loading) => {
    revealSpinner.stop();
    if (loading) revealSpinner.start();
    else showLoadingSpinner.value = false;
  },
  { immediate: true },
);
</script>

<template>
  <div
    :data-tab-id="props.view.id"
    :data-active="props.view.active"
    class="group flex h-(--knovum-control-height-sm) w-55 min-w-32 shrink items-center rounded-md bg-(--knovum-tab-bg-inactive) text-label text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary data-[active=true]:bg-surface-raised data-[active=true]:font-medium data-[active=true]:text-fg-primary data-[active=true]:shadow-control data-[active=true]:hover:bg-surface-raised"
    @auxclick.middle.prevent="props.view.canClose && emit('close')"
    @contextmenu.prevent="emit('contextMenu')"
    @keydown.shift.f10.prevent="emit('contextMenu')"
  >
    <TabsTrigger
      :value="props.view.id"
      class="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md px-3 text-left outline-none focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-stroke-focus"
    >
      <Loader2
        v-if="showLoadingSpinner"
        class="size-3.5 shrink-0 animate-spin text-fg-secondary"
        :stroke-width="1.8"
      />
      <component v-else :is="ICONS[props.view.kind]" class="size-3.5 shrink-0" :stroke-width="1.6" />
      <span class="truncate">{{ props.view.title }}</span>
    </TabsTrigger>
    <!-- The close button keeps a reserved slot, so the label never re-truncates on hover. -->
    <div class="relative mr-1.5 size-4 shrink-0">
      <button
        v-if="props.view.canClose"
        type="button"
        :aria-label="t('spaces.space.tabs.closeNamed', { title: props.view.title })"
        class="absolute inset-0 grid place-items-center rounded opacity-0 group-hover:opacity-100 hover:bg-surface-control-hover focus-visible:opacity-100"
        @click.stop="emit('close')"
      >
        <X class="size-3" :stroke-width="1.8" />
      </button>
    </div>
  </div>
</template>
