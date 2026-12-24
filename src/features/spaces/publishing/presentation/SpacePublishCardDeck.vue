<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CopyPlus,
  ImagePlus,
  Plus,
  Trash2,
} from "@lucide/vue";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSelect, { type SelectOption } from "../../../../shared/ui/UiSelect.vue";
import { renderCardSlideToPng, type RenderedCardSlide } from "../cards/card-renderer";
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

const activeSlideIndex = defineModel<number>("activeSlideIndex", { default: 0 });

const emit = defineEmits<{
  stageCards: [];
}>();

const { t } = useI18n();
const thumbnails = ref<RenderedCardSlide[]>([]);
let renderTimer: ReturnType<typeof setTimeout> | undefined;

const activeSlide = computed(() => props.draft.cardSlides[activeSlideIndex.value]);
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
    .filter((item): item is RenderedCardSlide => item !== null);
}

watch(
  () => [props.draft.cardTemplateId, props.draft.cardAspect, props.draft.cardSlides.length],
  () => {
    const maxIdx = Math.max(0, props.draft.cardSlides.length - 1);
    if (activeSlideIndex.value > maxIdx) activeSlideIndex.value = maxIdx;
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
    renderTimer = setTimeout(renderThumbnailsNow, 200);
  },
);

onBeforeUnmount(() => {
  if (renderTimer) clearTimeout(renderTimer);
});

function markCardEdited() {
  props.draft.stagedCardAssets = [];
  props.draft.userEdited = true;
}

function addSlide() {
  props.draft.cardSlides.push({
    id: `card-${Date.now()}`,
    heading: t("spaces.publishing.cards.newSlideHeading"),
    bullets: [""],
    footer: props.draft.cardSlides[0]?.footer ?? "Knovum",
  });
  markCardEdited();
  activeSlideIndex.value = props.draft.cardSlides.length - 1;
}

function duplicateSlide(index: number) {
  const source = props.draft.cardSlides[index];
  if (!source) return;
  props.draft.cardSlides.splice(index + 1, 0, {
    id: `card-${Date.now()}`,
    heading: source.heading,
    bullets: [...source.bullets],
    footer: source.footer,
  });
  markCardEdited();
  activeSlideIndex.value = index + 1;
}

function moveSlide(index: number, delta: -1 | 1) {
  const target = index + delta;
  if (target < 0 || target >= props.draft.cardSlides.length) return;
  const [moved] = props.draft.cardSlides.splice(index, 1);
  if (!moved) return;
  props.draft.cardSlides.splice(target, 0, moved);
  markCardEdited();
  activeSlideIndex.value = target;
}

function removeSlide(index: number) {
  if (props.draft.cardSlides.length <= 1) return;
  props.draft.cardSlides.splice(index, 1);
  markCardEdited();
  activeSlideIndex.value = Math.min(index, props.draft.cardSlides.length - 1);
}

function updateBullets(raw: string) {
  const slide = activeSlide.value;
  if (!slide) return;
  slide.bullets = raw.split("\n");
  markCardEdited();
}
</script>

<template>
  <section class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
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
        <span
          v-if="draft.stagedCardAssets.length > 0"
          class="inline-flex items-center gap-1 rounded-md bg-surface-success-subtle px-2 py-1 text-caption-sm font-medium text-fg-success"
          :title="t('spaces.publishing.cards.stagedReady', { count: draft.stagedCardAssets.length })"
        >
          <Check class="size-3" :stroke-width="2" />
          <span class="tabular-nums">{{ draft.stagedCardAssets.length }}</span>
        </span>
      </div>

      <UiButton size="sm" variant="secondary" :disabled="staging" @click="emit('stageCards')">
        <ImagePlus class="size-3.5" :stroke-width="1.55" />
        <span>
          {{ staging ? t("spaces.publishing.cards.rendering") : t("spaces.publishing.cards.renderAndStage") }}
        </span>
      </UiButton>
    </div>

    <div class="-mx-1.5 flex items-center gap-3 overflow-x-auto px-1.5 py-2">
      <button
        v-for="(slide, index) in draft.cardSlides"
        :key="slide.id"
        type="button"
        class="group relative shrink-0 overflow-hidden rounded-lg bg-surface-muted transition-all duration-150 ease-standard"
        :class="[
          isLandscape ? 'h-18 w-32' : 'h-26 w-19',
          activeSlideIndex === index
            ? 'scale-[1.02] shadow-panel outline-2 outline-offset-2 outline-stroke-accent'
            : 'border border-stroke-divider opacity-85 hover:opacity-100 hover:border-stroke-strong',
        ]"
        :title="index === 0 ? t('spaces.publishing.cards.coverSlide') : `#${index + 1}`"
        @click="activeSlideIndex = index"
      >
        <img
          v-if="thumbnails[index]"
          :src="thumbnails[index]?.dataUrl"
          :alt="slide.heading"
          class="size-full object-cover"
        />
        <span
          class="absolute right-1.5 bottom-1.5 rounded bg-surface-inverse/75 px-1.5 py-0.5 text-[10px] font-medium text-fg-inverse tabular-nums backdrop-blur-xs"
        >
          {{ index === 0 ? t("spaces.publishing.cards.coverSlide") : `0${index + 1}` }}
        </span>
      </button>

      <button
        type="button"
        class="flex shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-stroke-strong text-fg-tertiary transition-colors duration-120 hover:border-stroke-default-hover hover:bg-surface-control-hover hover:text-fg-primary"
        :class="isLandscape ? 'h-18 w-24' : 'h-26 w-19'"
        :title="t('spaces.publishing.cards.addSlide')"
        :aria-label="t('spaces.publishing.cards.addSlide')"
        @click="addSlide"
      >
        <Plus class="size-4" :stroke-width="1.6" />
      </button>
    </div>

    <div v-if="activeSlide" class="space-y-4 border-t border-stroke-divider pt-4">
      <div class="flex items-center justify-between gap-2">
        <span class="text-caption font-medium text-fg-secondary tabular-nums">
          {{
            activeSlideIndex === 0
              ? t("spaces.publishing.cards.coverSlide")
              : `#${activeSlideIndex + 1} / ${draft.cardSlides.length}`
          }}
        </span>

        <div class="flex items-center gap-0.5">
          <UiIconButton
            size="sm"
            :disabled="activeSlideIndex === 0"
            :label="t('spaces.publishing.sources.moveUp')"
            @click="moveSlide(activeSlideIndex, -1)"
          >
            <ArrowLeft class="size-3.5" :stroke-width="1.55" />
          </UiIconButton>
          <UiIconButton
            size="sm"
            :disabled="activeSlideIndex >= draft.cardSlides.length - 1"
            :label="t('spaces.publishing.sources.moveDown')"
            @click="moveSlide(activeSlideIndex, 1)"
          >
            <ArrowRight class="size-3.5" :stroke-width="1.55" />
          </UiIconButton>
          <UiIconButton
            size="sm"
            :label="t('spaces.publishing.cards.duplicateSlide')"
            @click="duplicateSlide(activeSlideIndex)"
          >
            <CopyPlus class="size-3.5" :stroke-width="1.55" />
          </UiIconButton>
          <UiIconButton
            v-if="draft.cardSlides.length > 1"
            size="sm"
            :label="t('common.remove')"
            @click="removeSlide(activeSlideIndex)"
          >
            <Trash2 class="size-3.5" :stroke-width="1.55" />
          </UiIconButton>
        </div>
      </div>

      <input
        v-model="activeSlide.heading"
        type="text"
        class="w-full bg-transparent text-title font-semibold tracking-title text-fg-primary outline-none placeholder:text-fg-tertiary"
        :placeholder="t('spaces.publishing.cards.headingPlaceholder')"
        @input="markCardEdited"
      />

      <textarea
        :value="activeSlide.bullets.join('\n')"
        rows="5"
        class="w-full resize-none rounded-lg bg-surface-muted/65 p-3 text-body-lg leading-7 text-fg-primary outline-none transition-colors focus:bg-surface-muted placeholder:text-fg-tertiary"
        :placeholder="t('spaces.publishing.cards.bulletsPlaceholder')"
        @input="updateBullets(($event.target as HTMLTextAreaElement).value)"
      />

      <input
        v-model="activeSlide.footer"
        type="text"
        class="w-full border-t border-stroke-divider/70 bg-transparent pt-2.5 text-caption text-fg-secondary outline-none placeholder:text-fg-tertiary"
        :placeholder="t('spaces.publishing.cards.footerPlaceholder')"
        @input="markCardEdited"
      />
    </div>
  </section>
</template>
