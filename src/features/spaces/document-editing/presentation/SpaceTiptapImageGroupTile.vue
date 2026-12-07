<script setup lang="ts">
import { PenLine, X } from "@lucide/vue";
import { computed, nextTick, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import {
  formatImagePlainCaption,
  isRichCaptionLayout,
  type ImageGroupLayout,
  type LightboxImageItem,
} from "../../../../shared/rich-content/image-group-layout";
import SpaceTiptapImageGroupCaption from "./SpaceTiptapImageGroupCaption.vue";

const props = defineProps<{
  item: LightboxImageItem;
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
  dragStart: [event: PointerEvent];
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
      :class="isEditable ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'"
      @pointerdown="(event) => emit('dragStart', event)"
      @click.stop="emit('preview')"
    >
      <img :src="item.src" :alt="plainCaption" draggable="false" />
      <button
        v-if="isEditable"
        type="button"
        data-image-group-interactive
        :aria-label="t('common.delete')"
        :title="t('common.delete')"
        class="absolute top-1.5 right-1.5 grid size-5.5 place-items-center rounded-full bg-neutral-950/60 text-white/90 opacity-0 backdrop-blur-xs transition-[opacity,background-color] duration-150 group-hover/item:opacity-100 hover:bg-red-500/90 hover:text-white"
        @pointerdown.stop
        @mousedown.prevent.stop
        @click.stop="emit('remove')"
      >
        <X class="size-3" :stroke-width="2" />
      </button>
      <button
        v-if="isEditable && !isRichCaption && !plainCaption && !editing"
        type="button"
        data-image-group-interactive
        :aria-label="t('spaces.richtext.image.caption.label')"
        :title="t('spaces.richtext.image.caption.label')"
        class="absolute right-1.5 bottom-1.5 grid size-5.5 place-items-center rounded-full bg-neutral-950/60 text-white/90 opacity-0 backdrop-blur-xs transition-[opacity,background-color] duration-150 group-hover/item:opacity-100 hover:bg-neutral-950/85 hover:text-white"
        @pointerdown.stop
        @mousedown.prevent.stop
        @click.stop="beginEdit"
      >
        <PenLine class="size-2.5" :stroke-width="2" />
      </button>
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
