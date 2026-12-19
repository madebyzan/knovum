<script setup lang="ts">
import { useTextareaAutosize } from "@vueuse/core";
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import {
  formatImageCardCaption,
  formatImagePlainCaption,
  isEditorialLayout,
  isRichCaptionLayout,
  parseImageGroupCaption,
  type ImageGroupLayout,
} from "../../../../shared/rich-content/markdown/image-group-layout";

const props = defineProps<{
  caption: string;
  layout: ImageGroupLayout;
  isEditable: boolean;
  editing: boolean;
}>();

const emit = defineEmits<{
  startEdit: [];
  stopEdit: [];
  updateAlt: [value: string];
}>();

const { t } = useI18n();
const inputRef = useTemplateRef<HTMLInputElement>("inputRef");
const descRef = useTemplateRef<HTMLTextAreaElement>("descRef");

const isRich = computed(() => isRichCaptionLayout(props.layout));
const isEditorial = computed(() => isEditorialLayout(props.layout));
const parsed = computed(() => parseImageGroupCaption(props.caption));
const plain = computed(() => formatImagePlainCaption(props.caption));

const focused = shallowRef(false);
const composing = shallowRef(false);
const expandCardDesc = shallowRef(false);
const draftTitle = shallowRef(parsed.value.title);
const draftDesc = shallowRef(parsed.value.description);
const draftPlain = shallowRef(plain.value);

const showDescription = computed(
  () => isEditorial.value || expandCardDesc.value || draftDesc.value.trim().length > 0,
);

watch(
  [() => props.caption, () => props.layout],
  () => {
    if (focused.value) return;
    draftTitle.value = parsed.value.title;
    draftDesc.value = parsed.value.description;
    draftPlain.value = plain.value;
    if (!draftDesc.value.trim()) expandCardDesc.value = false;
  },
  { immediate: true },
);

useTextareaAutosize({ element: descRef, input: draftDesc });

function onFocusField() {
  focused.value = true;
  emit("startEdit");
}

function commitRich(trimEdges: boolean) {
  emit("updateAlt", formatImageCardCaption(draftTitle.value, draftDesc.value, { trimEdges }));
}

function onBlurRich() {
  focused.value = false;
  composing.value = false;
  commitRich(true);
  if (!draftDesc.value.trim()) expandCardDesc.value = false;
  emit("stopEdit");
}

function onTitleEnter() {
  expandCardDesc.value = true;
  void nextTick(() => descRef.value?.focus());
}

function onTitleInput(event: Event) {
  draftTitle.value = (event.target as HTMLInputElement).value;
  if (!composing.value) commitRich(false);
}

function onDescInput(event: Event) {
  draftDesc.value = (event.target as HTMLTextAreaElement).value;
  if (!composing.value) commitRich(false);
}

function onPlainInput(event: Event) {
  draftPlain.value = (event.target as HTMLInputElement).value;
  if (!composing.value) emit("updateAlt", draftPlain.value);
}

function onBlurPlain() {
  focused.value = false;
  composing.value = false;
  emit("updateAlt", draftPlain.value.trim());
  emit("stopEdit");
}

defineExpose({ focusInput: () => inputRef.value?.focus() });
</script>

<template>
  <figcaption
    v-if="isRich"
    contenteditable="false"
    data-image-group-interactive
    class="ui-image-group-card-body"
  >
    <template v-if="isEditable">
      <input
        ref="inputRef"
        type="text"
        :value="draftTitle"
        :placeholder="
          isEditorial
            ? t('spaces.richtext.image.group.titlePlaceholder')
            : t('spaces.richtext.image.caption.placeholder')
        "
        class="ui-image-group-card-title w-full cursor-text bg-transparent p-0 caret-fg-accent outline-none select-text placeholder:font-normal placeholder:text-fg-tertiary/45 focus:placeholder:opacity-0"
        @mousedown.stop
        @click.stop
        @focus="onFocusField"
        @blur="onBlurRich"
        @compositionstart="composing = true"
        @compositionend="(e) => ((composing = false), onTitleInput(e))"
        @input="onTitleInput"
        @keydown.stop
        @keydown.enter.prevent="onTitleEnter"
      />
      <textarea
        v-if="showDescription"
        ref="descRef"
        rows="1"
        :value="draftDesc"
        :placeholder="t('spaces.richtext.image.group.descriptionPlaceholder')"
        class="ui-image-group-card-desc w-full cursor-text resize-none overflow-hidden bg-transparent p-0 caret-fg-accent outline-none select-text placeholder:text-fg-tertiary/40 focus:placeholder:opacity-0"
        @mousedown.stop
        @click.stop
        @focus="onFocusField"
        @blur="onBlurRich"
        @compositionstart="composing = true"
        @compositionend="(e) => ((composing = false), onDescInput(e))"
        @input="onDescInput"
        @keydown.stop
      />
    </template>
    <template v-else-if="parsed.title || parsed.description">
      <div v-if="parsed.title" class="ui-image-group-card-title">{{ parsed.title }}</div>
      <div v-if="parsed.description" class="ui-image-group-card-desc">{{ parsed.description }}</div>
    </template>
  </figcaption>

  <figcaption
    v-else-if="plain || editing"
    contenteditable="false"
    data-image-group-interactive
    class="ui-image-group-caption"
  >
    <input
      ref="inputRef"
      type="text"
      :value="draftPlain"
      :disabled="!isEditable"
      :placeholder="t('spaces.richtext.image.caption.placeholder')"
      class="w-full cursor-text bg-transparent p-0 text-center text-[12.5px] text-fg-secondary caret-fg-accent outline-none select-text placeholder:text-fg-tertiary/55 focus:text-fg-primary"
      @mousedown.stop
      @click.stop
      @focus="onFocusField"
      @blur="onBlurPlain"
      @compositionstart="composing = true"
      @compositionend="(e) => ((composing = false), onPlainInput(e))"
      @input="onPlainInput"
      @keydown.stop
      @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
    />
  </figcaption>
</template>
