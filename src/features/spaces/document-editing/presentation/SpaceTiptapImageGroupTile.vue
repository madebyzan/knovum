<script setup lang="ts">
import { PenLine, X } from "@lucide/vue";
import { computed, nextTick, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import {
  formatImagePlainCaption,
  isRichCaptionLayout,
  type ImageGroupLayout,
  type LightboxImage,
} from "../../../../shared/rich-content/markdown/image-group-layout";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import SpaceTiptapImageGroupCaption from "./SpaceTiptapImageGroupCaption.vue";

const props = defineProps<{
  item: LightboxImage;
  index: number;
  layout: ImageGroupLayout;
  isEditable: boolean;
  editing: boolean;
  dragSource: boolean;
  dragTarget: boolean;
}>();

const emit = defineEmits<{
  preview: [];
  remove: [];
  startEdit: [];
  stopEdit: [];
  updateAlt: [value: string];
  dragStart: [event: MouseEvent];
}>();

const { t } = useI18n();
const captionRef = useTemplateRef<InstanceType<typeof SpaceTiptapImageGroupCaption>>("captionRef");

const isRichCaption = computed(() => isRichCaptionLayout(props.layout));
const plainCaption = computed(() => formatImagePlainCaption(props.item.caption));

function beginEdit() {
  emit("startEdit");
  void nextTick(() => captionRef.value?.focusInput());
}
</script>

<template>
  <figure
    :data-image-tile-index="index"
    class="ui-image-group-item group/item"
    :class="[
      dragSource && 'opacity-45',
      dragTarget && 'ring-2 ring-fg-accent/80 ring-offset-1 ring-offset-surface-canvas',
    ]"
  >
    <div
      class="ui-image-group-media"
      :class="dragSource ? 'cursor-grabbing' : 'cursor-zoom-in'"
      @mousedown="(event) => emit('dragStart', event)"
      @click.stop="emit('preview')"
    >
      <img :src="item.src" :alt="plainCaption" draggable="false" />
      <div
        v-if="isEditable"
        data-image-group-interactive
        class="absolute right-1.5 bottom-1.5 inline-flex transform-gpu items-center gap-0.5 rounded-full bg-neutral-950/66 p-0.5 text-white/90 opacity-0 backdrop-blur-xs transition-opacity duration-150 [backface-visibility:hidden] group-hover/item:opacity-100"
        @mousedown.prevent.stop
      >
        <UiTooltip
          v-if="!isRichCaption && !plainCaption && !editing"
          :text="t('spaces.richtext.image.caption.label')"
          side="top"
        >
          <button
            type="button"
            :aria-label="t('spaces.richtext.image.caption.label')"
            class="grid size-5 place-items-center rounded-full transition-colors hover:bg-white/18 hover:text-white"
            @click.stop="beginEdit"
          >
            <PenLine class="pointer-events-none size-2.5" :stroke-width="2" />
          </button>
        </UiTooltip>
        <button
          type="button"
          :aria-label="t('common.delete')"
          class="grid size-5 place-items-center rounded-full transition-colors hover:bg-red-500/90 hover:text-white"
          @click.stop="emit('remove')"
        >
          <X class="pointer-events-none size-3" :stroke-width="2" />
        </button>
      </div>
    </div>

    <SpaceTiptapImageGroupCaption
      ref="captionRef"
      :caption="item.caption"
      :layout="layout"
      :is-editable="isEditable"
      :editing="editing"
      @start-edit="emit('startEdit')"
      @stop-edit="emit('stopEdit')"
      @update-alt="(value) => emit('updateAlt', value)"
    />
  </figure>
</template>
