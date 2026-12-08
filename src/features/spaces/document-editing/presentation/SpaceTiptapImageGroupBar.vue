<script setup lang="ts">
import { ArrowLeftRight, ImagePlus, SplitSquareVertical } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { isEditorialLayout, type ImageGroupLayout } from "../../../../shared/rich-content/image-group-layout";
import SpaceTiptapImageLayoutIcon from "./SpaceTiptapImageLayoutIcon.vue";

const props = defineProps<{
  layout: ImageGroupLayout;
  imageCount: number;
  visible: boolean;
}>();

const emit = defineEmits<{
  setLayout: [layout: ImageGroupLayout];
  addImages: [];
  splitGroup: [];
}>();

const { t } = useI18n();

const LAYOUT_OPTIONS: ReadonlyArray<{
  readonly id: ImageGroupLayout;
  readonly labelKey: string;
  readonly minImages?: number;
}> = [
  { id: "auto", labelKey: "spaces.richtext.image.group.auto", minImages: 2 },
  { id: "gallery", labelKey: "spaces.richtext.image.group.gallery", minImages: 2 },
  { id: "compare", labelKey: "spaces.richtext.image.group.compare", minImages: 2 },
  { id: "masonry", labelKey: "spaces.richtext.image.group.masonry", minImages: 2 },
  { id: "cards", labelKey: "spaces.richtext.image.group.cards" },
  { id: "media-left", labelKey: "spaces.richtext.image.group.editorial" },
  { id: "stack", labelKey: "spaces.richtext.image.group.stack" },
];

const isEditorial = computed(() => isEditorialLayout(props.layout));

function isOptionActive(id: ImageGroupLayout): boolean {
  if (id === "media-left") return isEditorial.value;
  return props.layout === id;
}

function selectOption(id: ImageGroupLayout) {
  if (id === "media-left" && isEditorial.value) return;
  emit("setLayout", id);
}

function flipEditorialSide() {
  emit("setLayout", props.layout === "media-left" ? "media-right" : "media-left");
}
</script>

<template>
  <div
    contenteditable="false"
    data-image-group-interactive
    data-testid="image-group-bar"
    class="absolute inset-x-0 -top-9.5 z-20 flex items-center justify-between gap-2 pb-2 transition-opacity duration-150 ease-standard"
    :class="
      visible
        ? 'pointer-events-auto opacity-100'
        : 'pointer-events-none opacity-0 group-hover/img-group:pointer-events-auto group-hover/img-group:opacity-100'
    "
  >
    <div
      class="inline-flex items-center gap-0.5 rounded-lg border border-stroke-strong bg-surface-overlay p-0.5 whitespace-nowrap shadow-popover"
    >
      <button
        v-for="option in LAYOUT_OPTIONS"
        :key="option.id"
        type="button"
        :data-testid="`image-group-layout-${option.id}`"
        :disabled="Boolean(option.minImages && imageCount < option.minImages)"
        class="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-caption-sm font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-40"
        :class="
          isOptionActive(option.id)
            ? 'bg-surface-selected text-fg-primary'
            : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
        "
        @mousedown.prevent.stop
        @click.stop="selectOption(option.id)"
      >
        <SpaceTiptapImageLayoutIcon
          :kind="option.id === 'media-left' && layout === 'media-right' ? 'media-right' : option.id"
          class="size-3.5 shrink-0"
        />
        <span>{{ t(option.labelKey) }}</span>
      </button>
    </div>

    <div
      class="inline-flex items-center gap-0.5 rounded-lg border border-stroke-strong bg-surface-overlay p-0.5 shadow-popover"
    >
      <button
        v-if="isEditorial"
        type="button"
        data-testid="image-group-flip"
        :title="t('spaces.richtext.image.group.flipSide')"
        :aria-label="t('spaces.richtext.image.group.flipSide')"
        class="grid size-6 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        @mousedown.prevent.stop
        @click.stop="flipEditorialSide"
      >
        <ArrowLeftRight class="size-3.5" :stroke-width="1.65" />
      </button>
      <button
        type="button"
        data-testid="image-group-add"
        :title="t('spaces.richtext.image.group.addImage')"
        :aria-label="t('spaces.richtext.image.group.addImage')"
        class="grid size-6 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        @mousedown.prevent.stop
        @click.stop="emit('addImages')"
      >
        <ImagePlus class="size-3.5" :stroke-width="1.65" />
      </button>
      <button
        type="button"
        data-testid="image-group-split"
        :title="
          imageCount === 1
            ? t('spaces.richtext.image.group.unwrapSingle')
            : t('spaces.richtext.image.group.split')
        "
        :aria-label="
          imageCount === 1
            ? t('spaces.richtext.image.group.unwrapSingle')
            : t('spaces.richtext.image.group.split')
        "
        class="grid size-6 place-items-center rounded-md text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        @mousedown.prevent.stop
        @click.stop="emit('splitGroup')"
      >
        <SplitSquareVertical class="size-3.5" :stroke-width="1.65" />
      </button>
    </div>
  </div>
</template>
