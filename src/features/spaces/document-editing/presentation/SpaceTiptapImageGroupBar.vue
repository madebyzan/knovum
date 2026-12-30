<script setup lang="ts">
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ImagePlus,
  Maximize2,
  Minimize2,
  SplitSquareVertical,
} from "@lucide/vue";
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import {
  isEditorialLayout,
  supportsImageGroupFit,
  type ImageGroupFit,
  type ImageGroupLayout,
} from "../../../../shared/rich-content/markdown/image-group-layout";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import SpaceTiptapImageLayoutIcon from "./SpaceTiptapImageLayoutIcon.vue";

const props = defineProps<{
  layout: ImageGroupLayout;
  fit: ImageGroupFit;
  imageCount: number;
  visible: boolean;
}>();

const emit = defineEmits<{
  setLayout: [layout: ImageGroupLayout];
  toggleFit: [];
  addImages: [];
  splitGroup: [];
}>();

const { t } = useI18n();
const menuOpen = shallowRef(false);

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
const canToggleFit = computed(() => supportsImageGroupFit(props.layout));
const activeOption = computed(
  () =>
    LAYOUT_OPTIONS.find((option) =>
      option.id === "media-left" ? isEditorial.value : option.id === props.layout,
    ) ?? LAYOUT_OPTIONS[0]!,
);
const activeIconKind = computed(() =>
  props.layout === "media-right" ? "media-right" : activeOption.value.id,
);

function isOptionActive(id: ImageGroupLayout): boolean {
  return id === "media-left" ? isEditorial.value : props.layout === id;
}

function selectOption(id: ImageGroupLayout) {
  menuOpen.value = false;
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
    class="absolute top-2.5 right-2.5 z-20 transform-gpu transition-opacity duration-150 ease-standard [backface-visibility:hidden]"
    :class="
      visible || menuOpen
        ? 'pointer-events-auto opacity-100'
        : 'pointer-events-none opacity-0 group-hover/img-group:pointer-events-auto group-hover/img-group:opacity-100'
    "
  >
    <div
      class="inline-flex transform-gpu items-center gap-0.5 rounded-lg border border-white/12 bg-neutral-950/76 p-0.5 text-white/90 shadow-lg backdrop-blur-md [backface-visibility:hidden]"
    >
      <PopoverRoot v-model:open="menuOpen">
        <PopoverTrigger as-child>
          <button
            type="button"
            data-testid="image-group-layout-trigger"
            class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-caption-sm font-medium whitespace-nowrap text-white/90 transition-colors hover:bg-white/14 hover:text-white"
            @mousedown.prevent.stop
          >
            <SpaceTiptapImageLayoutIcon :kind="activeIconKind" class="size-3.5 shrink-0" />
            <span>{{ t(activeOption.labelKey) }}</span>
            <ChevronDown class="pointer-events-none size-3 shrink-0 opacity-70" :stroke-width="1.75" />
          </button>
        </PopoverTrigger>
        <PopoverPortal>
          <PopoverContent
            side="bottom"
            align="end"
            :side-offset="6"
            :collision-padding="10"
            data-image-group-interactive
            class="z-50 min-w-36 rounded-xl border border-stroke-strong bg-surface-overlay p-1 shadow-popover outline-none"
            @open-auto-focus.prevent
          >
            <button
              v-for="option in LAYOUT_OPTIONS"
              :key="option.id"
              type="button"
              :data-testid="`image-group-layout-${option.id}`"
              :disabled="Boolean(option.minImages && imageCount < option.minImages)"
              class="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-caption font-medium transition-colors disabled:pointer-events-none disabled:opacity-40"
              :class="
                isOptionActive(option.id)
                  ? 'bg-surface-selected text-fg-primary'
                  : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
              "
              @mousedown.prevent.stop
              @click.stop="selectOption(option.id)"
            >
              <span class="inline-flex items-center gap-2">
                <SpaceTiptapImageLayoutIcon
                  :kind="option.id === 'media-left' && layout === 'media-right' ? 'media-right' : option.id"
                  class="size-3.5 shrink-0"
                />
                <span>{{ t(option.labelKey) }}</span>
              </span>
              <Check
                v-if="isOptionActive(option.id)"
                class="pointer-events-none size-3.5 shrink-0 text-fg-accent"
                :stroke-width="2"
              />
            </button>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>

      <span class="mx-0.5 h-3.5 w-px bg-white/16" />

      <UiTooltip
        v-if="canToggleFit"
        :text="
          fit === 'contain'
            ? t('spaces.richtext.image.group.fitCover')
            : t('spaces.richtext.image.group.fitContain')
        "
        side="top"
      >
        <button
          type="button"
          data-testid="image-group-fit"
          :aria-label="
            fit === 'contain'
              ? t('spaces.richtext.image.group.fitCover')
              : t('spaces.richtext.image.group.fitContain')
          "
          class="grid size-6 place-items-center rounded-md transition-colors hover:bg-white/14 hover:text-white"
          :class="fit === 'contain' ? 'bg-white/18 text-white' : 'text-white/80'"
          @mousedown.prevent.stop
          @click.stop="emit('toggleFit')"
        >
          <Maximize2 v-if="fit === 'contain'" class="pointer-events-none size-3.5" :stroke-width="1.6" />
          <Minimize2 v-else class="pointer-events-none size-3.5" :stroke-width="1.6" />
        </button>
      </UiTooltip>

      <UiTooltip v-if="isEditorial" :text="t('spaces.richtext.image.group.flipSide')" side="top">
        <button
          type="button"
          data-testid="image-group-flip"
          :aria-label="t('spaces.richtext.image.group.flipSide')"
          class="grid size-6 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/14 hover:text-white"
          @mousedown.prevent.stop
          @click.stop="flipEditorialSide"
        >
          <ArrowLeftRight class="pointer-events-none size-3.5" :stroke-width="1.6" />
        </button>
      </UiTooltip>

      <UiTooltip :text="t('spaces.richtext.image.group.addImage')" side="top">
        <button
          type="button"
          data-testid="image-group-add"
          :aria-label="t('spaces.richtext.image.group.addImage')"
          class="grid size-6 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/14 hover:text-white"
          @mousedown.prevent.stop
          @click.stop="emit('addImages')"
        >
          <ImagePlus class="pointer-events-none size-3.5" :stroke-width="1.6" />
        </button>
      </UiTooltip>

      <UiTooltip
        :text="
          imageCount === 1
            ? t('spaces.richtext.image.group.unwrapSingle')
            : t('spaces.richtext.image.group.split')
        "
        side="top"
      >
        <button
          type="button"
          data-testid="image-group-split"
          :aria-label="
            imageCount === 1
              ? t('spaces.richtext.image.group.unwrapSingle')
              : t('spaces.richtext.image.group.split')
          "
          class="grid size-6 place-items-center rounded-md text-white/80 transition-colors hover:bg-white/14 hover:text-white"
          @mousedown.prevent.stop
          @click.stop="emit('splitGroup')"
        >
          <SplitSquareVertical class="pointer-events-none size-3.5" :stroke-width="1.6" />
        </button>
      </UiTooltip>
    </div>
  </div>
</template>
