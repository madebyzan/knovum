<script setup lang="ts">
import { ImageOff, Maximize2 } from "@lucide/vue";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { formatBytes } from "../../../../../../shared/format/bytes";
import UiSkeleton from "../../../../../../shared/ui/UiSkeleton.vue";
import { spaceAssetSource } from "../../../../assets/node-preview-source";
import type { DocumentResourceProjection } from "./document-resource-projection";

const props = defineProps<{
  item: DocumentResourceProjection;
  index: number;
  previewHeight: number;
  sourceRevision: string;
}>();
const emit = defineEmits<{ select: [] }>();
const { t } = useI18n();
const source = computed(() => spaceAssetSource(props.item.resource.path, props.sourceRevision));
const loaded = shallowRef(false);
const failed = shallowRef(false);
watch(source, () => {
  loaded.value = false;
  failed.value = false;
});
</script>

<template>
  <button
    type="button"
    :data-resource-id="item.resource.id"
    class="group relative isolate block w-full [transform:translateZ(0)] cursor-pointer appearance-none overflow-hidden rounded-lg border border-stroke-divider bg-surface-panel text-left transition-colors duration-150 select-none [-webkit-mask-image:-webkit-radial-gradient(white,black)] hover:border-stroke-default-hover hover:bg-surface-control-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-stroke-focus"
    :aria-label="`${t('spaces.processing.document.resources.open', { index: index + 1 })}: ${item.locationLabel}${failed ? ` · ${t('spaces.processing.imageUnavailable')}` : ''}`"
    @click="emit('select')"
  >
    <div
      data-resource-preview
      class="relative grid size-full place-items-center overflow-hidden rounded-[inherit] bg-surface-muted"
      :style="{ height: `${previewHeight}px` }"
    >
      <div v-if="failed" class="flex flex-col items-center gap-1.5 px-2 text-center text-fg-tertiary">
        <ImageOff class="size-4" :stroke-width="1.5" />
        <span class="text-caption-sm font-medium">{{ t("spaces.processing.imageUnavailable") }}</span>
        <span class="max-w-full truncate text-caption-sm text-fg-tertiary/80">{{ item.locationLabel }}</span>
      </div>
      <UiSkeleton
        v-if="!loaded && !failed"
        rounded="lg"
        class="pointer-events-none absolute inset-0 size-full"
      />
      <img
        v-if="!failed"
        :src="source"
        :width="item.resource.width"
        :height="item.resource.height"
        alt=""
        class="size-full object-contain transition-opacity duration-220 ease-out motion-reduce:transition-none"
        :class="loaded ? 'opacity-100' : 'opacity-0'"
        loading="lazy"
        decoding="async"
        draggable="false"
        @load="loaded = true"
        @error="failed = true"
      />
      <span
        v-if="!failed"
        class="pointer-events-none absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-md bg-black/55 text-fg-on-image opacity-0 shadow-control ring-1 ring-stroke-on-image/20 backdrop-blur-md transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden="true"
      >
        <Maximize2 class="size-3" :stroke-width="1.8" />
      </span>
      <div
        v-if="!failed"
        class="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-2 pt-6 pb-1.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        <strong
          :title="item.locationLabel"
          class="block truncate text-caption font-medium text-fg-on-image drop-shadow-sm"
        >
          {{ item.locationLabel }}
        </strong>
        <span class="mt-0.5 block truncate text-caption-sm text-fg-on-image/80 drop-shadow-sm">
          {{ item.resource.width }} × {{ item.resource.height }} ·
          {{ formatBytes(item.resource.byteSize) }}
        </span>
      </div>
    </div>
  </button>
</template>
