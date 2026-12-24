<script setup lang="ts">
import { Check, ImagePlus, Plus, Trash2, X } from "@lucide/vue";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSelect, { type SelectOption } from "../../../../shared/ui/UiSelect.vue";
import { renderCardSlideToPng, type RenderedVisualCard } from "../cards/card-renderer";
import {
  VISUAL_CARD_TEMPLATES,
  type VisualCardAspectId,
  type VisualCardTemplateId,
} from "../cards/card-templates";
import type { PlatformDraftState } from "../draft-state";
import { PUBLISH_CARD_TEMPLATE_LABEL_KEYS } from "../publish-labels";

const props = defineProps<{
  draft: PlatformDraftState;
  staging: boolean;
}>();

const emit = defineEmits<{
  stageCards: [];
}>();

const { t } = useI18n();
const editingIndex = ref<number | null>(null);
const thumbnails = ref<RenderedVisualCard[]>([]);
let renderTimer: ReturnType<typeof setTimeout> | undefined;

const activeSlide = computed(() =>
  editingIndex.value === null ? undefined : props.draft.cardSlides[editingIndex.value],
);
const isLandscape = computed(() => props.draft.cardAspect === "16:9");

const templateOptions = computed<SelectOption<VisualCardTemplateId>[]>(() =>
  VISUAL_CARD_TEMPLATES.map((tpl) => ({
    value: tpl.id,
    label: t(PUBLISH_CARD_TEMPLATE_LABEL_KEYS[tpl.id]),
  })),
);

const aspectOptions: SelectOption<VisualCardAspectId>[] = [
  { value: "3:4", label: "3:4" },
  { value: "4:5", label: "4:5" },
  { value: "16:9", label: "16:9" },
];

function renderThumbnailsNow() {
  thumbnails.value = props.draft.cardSlides
    .map((slide, index) =>
      renderCardSlideToPng({
        slide,
        index,
        total: props.draft.cardSlides.length,
        templateId: props.draft.cardTemplateId,
        aspect: props.draft.cardAspect,
      }),
    )
    .filter((item): item is RenderedVisualCard => item !== null);
}

watch(
  () => [props.draft.cardTemplateId, props.draft.cardAspect, props.draft.cardSlides.length],
  () => {
    if (editingIndex.value !== null && editingIndex.value >= props.draft.cardSlides.length) {
      editingIndex.value = Math.max(0, props.draft.cardSlides.length - 1);
    }
    if (renderTimer) clearTimeout(renderTimer);
    renderThumbnailsNow();
  },
  { immediate: true },
);

watch(
  () =>
    props.draft.cardSlides
      .map((s) => `${s.id}:${s.heading}:${s.bullets.join("\u001f")}:${s.footer}`)
      .join("\u001e"),
  () => {
    if (renderTimer) clearTimeout(renderTimer);
    renderTimer = setTimeout(renderThumbnailsNow, 220);
  },
);

onBeforeUnmount(() => {
  if (renderTimer) clearTimeout(renderTimer);
});

function toggleSlide(index: number) {
  editingIndex.value = editingIndex.value === index ? null : index;
}

function addSlide() {
  props.draft.cardSlides.push({
    id: `card-${Date.now()}`,
    heading: t("spaces.publishing.cards.newSlideHeading"),
    bullets: [""],
    footer: props.draft.cardSlides[0]?.footer ?? "Knovum",
  });
  props.draft.stagedCardAssets = [];
  props.draft.userEdited = true;
  editingIndex.value = props.draft.cardSlides.length - 1;
}

function removeSlide(index: number) {
  if (props.draft.cardSlides.length <= 1) return;
  props.draft.cardSlides.splice(index, 1);
  props.draft.stagedCardAssets = [];
  props.draft.userEdited = true;
  editingIndex.value = Math.min(index, props.draft.cardSlides.length - 1);
}

function updateBullets(raw: string) {
  const slide = activeSlide.value;
  if (!slide) return;
  slide.bullets = raw.split("\n");
  props.draft.stagedCardAssets = [];
  props.draft.userEdited = true;
}

function markCardEdited() {
  props.draft.stagedCardAssets = [];
  props.draft.userEdited = true;
}
</script>

<template>
  <section class="space-y-2.5">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <span class="text-caption font-medium text-fg-secondary">
          {{ t("spaces.publishing.cards.title") }}
        </span>
        <span class="text-caption-sm text-fg-tertiary tabular-nums">
          {{ draft.cardSlides.length }}
        </span>
        <span
          v-if="draft.stagedCardAssets.length > 0"
          class="inline-flex items-center gap-1 rounded-full bg-surface-success-subtle px-2 py-0.5 text-caption-sm font-medium text-fg-success"
          :title="t('spaces.publishing.cards.stagedReady', { count: draft.stagedCardAssets.length })"
        >
          <Check class="size-3" :stroke-width="2" />
          <span class="tabular-nums">{{ draft.stagedCardAssets.length }}</span>
        </span>
      </div>

      <UiButton size="sm" variant="ghost" :disabled="staging" @click="emit('stageCards')">
        <ImagePlus class="size-3.5" :stroke-width="1.55" />
        <span>
          {{ staging ? t("spaces.publishing.cards.rendering") : t("spaces.publishing.cards.renderAndStage") }}
        </span>
      </UiButton>
    </div>

    <div class="flex items-center gap-2 overflow-x-auto pb-1">
      <button
        v-for="(slide, index) in draft.cardSlides"
        :key="slide.id"
        type="button"
        class="group relative shrink-0 overflow-hidden rounded-lg border bg-surface-muted transition-all duration-150 ease-standard"
        :class="[
          isLandscape ? 'h-16 w-28' : 'h-22 w-16',
          editingIndex === index
            ? 'border-stroke-accent ring-2 ring-stroke-accent/25'
            : 'border-stroke-divider hover:border-stroke-strong',
        ]"
        :title="index === 0 ? t('spaces.publishing.cards.coverSlide') : `#${index + 1}`"
        @click="toggleSlide(index)"
      >
        <img
          v-if="thumbnails[index]"
          :src="thumbnails[index]?.dataUrl"
          :alt="slide.heading"
          class="size-full object-cover"
        />
        <span
          class="absolute right-1 bottom-1 rounded bg-surface-inverse/70 px-1 py-px text-[10px] font-medium text-fg-inverse tabular-nums"
        >
          {{ index === 0 ? t("spaces.publishing.cards.coverSlide") : `#${index + 1}` }}
        </span>
      </button>

      <button
        type="button"
        class="flex shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-stroke-strong text-fg-tertiary transition-colors duration-120 hover:border-stroke-default-hover hover:bg-surface-control-hover hover:text-fg-primary"
        :class="isLandscape ? 'h-16 w-20' : 'h-22 w-16'"
        :title="t('spaces.publishing.cards.addSlide')"
        :aria-label="t('spaces.publishing.cards.addSlide')"
        @click="addSlide"
      >
        <Plus class="size-4" :stroke-width="1.55" />
      </button>
    </div>

    <div
      v-if="activeSlide && editingIndex !== null"
      class="space-y-2.5 rounded-panel border border-stroke-divider bg-surface-panel p-3.5"
    >
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <div class="w-36">
            <UiSelect
              v-model="draft.cardTemplateId"
              size="sm"
              :label="t('spaces.publishing.cards.template')"
              :options="templateOptions"
              @update:model-value="markCardEdited"
            />
          </div>
          <div class="w-24">
            <UiSelect
              v-model="draft.cardAspect"
              size="sm"
              :label="t('spaces.publishing.cards.aspect')"
              :options="aspectOptions"
              @update:model-value="markCardEdited"
            />
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-0.5">
          <UiIconButton
            v-if="draft.cardSlides.length > 1"
            size="sm"
            :label="t('common.remove')"
            @click="removeSlide(editingIndex)"
          >
            <Trash2 class="size-3.5" :stroke-width="1.55" />
          </UiIconButton>
          <UiIconButton size="sm" :label="t('common.close')" @click="editingIndex = null">
            <X class="size-3.5" :stroke-width="1.55" />
          </UiIconButton>
        </div>
      </div>

      <input
        v-model="activeSlide.heading"
        type="text"
        class="h-8 w-full rounded-md border border-stroke-default bg-surface-raised px-2.5 text-body font-medium text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :placeholder="t('spaces.publishing.cards.headingPlaceholder')"
        @input="markCardEdited"
      />
      <textarea
        :value="activeSlide.bullets.join('\n')"
        rows="4"
        class="w-full resize-y rounded-md border border-stroke-default bg-surface-raised p-2.5 text-caption leading-6 text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :placeholder="t('spaces.publishing.cards.bulletsPlaceholder')"
        @input="updateBullets(($event.target as HTMLTextAreaElement).value)"
      />
    </div>
  </section>
</template>
