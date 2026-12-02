<script setup lang="ts">
import { Copy, Download, LocateFixed } from "@lucide/vue";
import { useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSearchInput from "../../../../shared/ui/UiSearchInput.vue";

const query = defineModel<string>({ required: true });

defineProps<{
  isVideo: boolean;
  autoFollow: boolean;
  exportItems: readonly { id: string; label: string; onSelect: () => void }[];
}>();

const emit = defineEmits<{
  toggleFollow: [];
  copyAll: [];
}>();

const { t } = useI18n();
const searchWrapper = useTemplateRef<HTMLElement>("searchWrapper");

function focusSearch() {
  searchWrapper.value?.querySelector<HTMLInputElement>("input")?.focus();
}

defineExpose({ focusSearch });
</script>

<template>
  <div
    ref="searchWrapper"
    data-reader-ignore-selection
    class="shrink-0 border-b border-stroke-divider/70 bg-surface-panel/60 px-3 py-2 select-none"
  >
    <div class="flex items-center gap-1.5" :class="!isVideo && '@3xl:mx-auto @3xl:w-full @3xl:max-w-3xl'">
      <UiSearchInput
        v-model="query"
        size="sm"
        class="min-w-0 flex-1"
        :placeholder="t('spaces.transcript.text.search')"
      />
      <UiIconButton
        size="sm"
        tooltip
        :active="autoFollow"
        :label="t('spaces.media.player.followPlayback')"
        @click="emit('toggleFollow')"
      >
        <LocateFixed class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiIconButton size="sm" tooltip :label="t('spaces.transcript.text.copyAll')" @click="emit('copyAll')">
        <Copy class="size-3.5" />
      </UiIconButton>
      <UiDropdownMenu :items="exportItems" align="end">
        <template #trigger>
          <UiIconButton size="sm" tooltip :label="t('spaces.transcript.text.export')">
            <Download class="size-3.5" />
          </UiIconButton>
        </template>
      </UiDropdownMenu>
    </div>
  </div>
</template>
