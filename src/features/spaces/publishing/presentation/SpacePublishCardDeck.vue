<script setup lang="ts">
import { ChevronLeft, ChevronRight, CopyPlus, ImageDown, Layers, Plus, Trash2 } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import {
  buildInitialCardSlides,
  getVisualCardTemplate,
  VISUAL_CARD_TEMPLATES,
  type VisualCardAspectId,
  type VisualCardTemplateId,
} from "../cards/card-templates";
import type { ParsedCardSlideDraft } from "../formatting/thread-splitter";
import { PUBLISH_CARD_TEMPLATE_LABEL_KEYS } from "../publish-labels";

const props = defineProps<{
  slides: readonly ParsedCardSlideDraft[];
  templateId: VisualCardTemplateId;
  aspect: VisualCardAspectId;
  recommendedRatios?: readonly string[];
  title: string;
  bodyMarkdown: string;
  rendering: boolean;
}>();

const activeIndex = defineModel<number>("activeIndex", { required: true });
const emit = defineEmits<{
  updateSlides: [slides: ParsedCardSlideDraft[]];
  updateTemplate: [templateId: VisualCardTemplateId];
  updateAspect: [aspect: VisualCardAspectId];
  renderAll: [];
}>();

const { t } = useI18n();
const selectedIndex = ref(0);

watch(
  activeIndex,
  (idx) => {
    if (props.slides.length > 0) selectedIndex.value = Math.min(Math.max(0, idx), props.slides.length - 1);
  },
  { immediate: true },
);

watch(
  () => props.slides.length,
  (len) => {
    if (len === 0) selectedIndex.value = 0;
    else if (selectedIndex.value >= len) {
      selectedIndex.value = len - 1;
      activeIndex.value = selectedIndex.value;
    }
  },
);

const currentSlide = computed(() => props.slides[selectedIndex.value] ?? null);
const activeTemplate = computed(() => getVisualCardTemplate(props.templateId));
const aspectOptions = computed<Array<{ value: VisualCardAspectId; label: string }>>(() => {
  const all: Array<{ value: VisualCardAspectId; label: string }> = [
    { value: "3:4", label: "3:4" },
    { value: "4:5", label: "4:5" },
    { value: "16:9", label: "16:9" },
  ];
  const rec = props.recommendedRatios;
  if (!rec?.length) return all;
  const filtered = all.filter((opt) => rec.includes(opt.value));
  return filtered.length > 0 ? filtered : all.slice(0, 2);
});

function selectSlide(idx: number) {
  selectedIndex.value = idx;
  activeIndex.value = idx;
}

function autoBuildSlides() {
  emit(
    "updateSlides",
    buildInitialCardSlides(props.title, props.bodyMarkdown, t("spaces.publishing.cards.defaultFooter")),
  );
  selectSlide(0);
}

function addSlide() {
  const slide: ParsedCardSlideDraft = {
    id: `card-${Date.now()}-${props.slides.length + 1}`,
    heading: "",
    bullets: [""],
    footer: t("spaces.publishing.cards.defaultFooter"),
  };
  emit("updateSlides", [...props.slides, slide]);
  selectSlide(props.slides.length);
}

function duplicateSlide() {
  const cur = currentSlide.value;
  if (!cur) return;
  const next = [...props.slides];
  next.splice(selectedIndex.value + 1, 0, {
    ...cur,
    id: `card-${Date.now()}-copy`,
    bullets: [...cur.bullets],
  });
  emit("updateSlides", next);
  selectSlide(selectedIndex.value + 1);
}

function moveSlide(delta: -1 | 1) {
  const target = selectedIndex.value + delta;
  if (target < 0 || target >= props.slides.length) return;
  const next = [...props.slides];
  [next[selectedIndex.value], next[target]] = [next[target]!, next[selectedIndex.value]!];
  emit("updateSlides", next);
  selectSlide(target);
}

function removeSlide(idx: number) {
  const next = props.slides.filter((_, i) => i !== idx);
  emit("updateSlides", next);
  selectSlide(Math.max(0, Math.min(idx, next.length - 1)));
}

function updateCurrentSlide(patch: Partial<ParsedCardSlideDraft>) {
  const idx = selectedIndex.value;
  const current = props.slides[idx];
  if (!current) return;
  const next = [...props.slides];
  next[idx] = { ...current, ...patch };
  emit("updateSlides", next);
}
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <button
          v-for="tpl in VISUAL_CARD_TEMPLATES"
          :key="tpl.id"
          type="button"
          class="inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-caption transition-colors duration-120"
          :class="
            templateId === tpl.id
              ? 'border-stroke-focus bg-surface-raised font-medium text-fg-primary shadow-control'
              : 'border-stroke-divider bg-surface-muted/50 text-fg-secondary hover:border-stroke-default hover:text-fg-primary'
          "
          @click="emit('updateTemplate', tpl.id)"
        >
          <span
            class="size-2.5 shrink-0 rounded-full ring-1 ring-stroke-default"
            :style="{ backgroundColor: tpl.accentColor }"
          />
          <span>{{ t(PUBLISH_CARD_TEMPLATE_LABEL_KEYS[tpl.id]) }}</span>
        </button>
      </div>
      <div class="flex items-center gap-2">
        <UiSegmentedControl
          :model-value="aspect"
          size="sm"
          :options="aspectOptions"
          :aria-label="t('spaces.publishing.cards.aspect')"
          @update:model-value="emit('updateAspect', $event)"
        />
        <UiButton size="sm" variant="secondary" :loading="rendering" @click="emit('renderAll')">
          <ImageDown v-if="!rendering" class="size-3.5 text-fg-accent" :stroke-width="1.65" />
          <span>{{ t("spaces.publishing.cards.renderToImages") }}</span>
        </UiButton>
      </div>
    </div>

    <div v-if="slides.length === 0" class="rounded-xl bg-surface-muted/60 px-6 py-10 text-center">
      <p class="text-body font-medium text-fg-primary">{{ t("spaces.publishing.cards.title") }}</p>
      <p class="mt-1 text-caption text-fg-tertiary">{{ t("spaces.publishing.cards.emptyHint") }}</p>
      <div class="mt-4 flex items-center justify-center gap-2">
        <UiButton size="sm" variant="primary" @click="autoBuildSlides">
          <Layers class="size-3.5" :stroke-width="1.65" />
          <span>{{ t("spaces.publishing.cards.autoBuild") }}</span>
        </UiButton>
        <UiButton size="sm" variant="secondary" @click="addSlide">
          <Plus class="size-3.5" :stroke-width="1.65" />
          <span>{{ t("spaces.publishing.cards.addSlide") }}</span>
        </UiButton>
      </div>
    </div>

    <template v-else>
      <div class="scrollbar-none flex items-center gap-2.5 overflow-x-auto px-1 py-2">
        <button
          v-for="(slide, idx) in slides"
          :key="slide.id"
          type="button"
          class="flex h-20 w-16 shrink-0 flex-col justify-between rounded-lg p-2 text-left transition-opacity duration-150 ease-standard"
          :style="{ backgroundColor: activeTemplate.bgTop, color: activeTemplate.titleColor }"
          :class="
            selectedIndex === idx
              ? 'shadow-control outline-2 outline-offset-2 outline-stroke-focus'
              : 'opacity-75 ring-1 ring-stroke-divider hover:opacity-100'
          "
          @click="selectSlide(idx)"
        >
          <span
            class="text-[9px] font-semibold tracking-wider uppercase"
            :style="{ color: activeTemplate.accentColor }"
          >
            {{ String(idx + 1).padStart(2, "0") }}
          </span>
          <span class="line-clamp-3 text-[9.5px] leading-tight font-medium">
            {{ slide.heading || t("spaces.publishing.cards.untitledSlide") }}
          </span>
        </button>
        <button
          type="button"
          class="grid h-20 w-14 shrink-0 place-items-center rounded-lg border border-dashed border-stroke-default text-fg-tertiary transition-colors duration-120 hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary"
          :title="t('spaces.publishing.cards.addSlide')"
          @click="addSlide"
        >
          <Plus class="size-4" :stroke-width="1.6" />
        </button>
      </div>

      <div v-if="currentSlide" class="space-y-3 border-t border-stroke-divider pt-4">
        <div class="flex items-center justify-between gap-2">
          <span class="text-caption font-medium text-fg-secondary tabular-nums">
            {{ String(selectedIndex + 1).padStart(2, "0") }} / {{ String(slides.length).padStart(2, "0") }} ·
            {{
              selectedIndex === 0
                ? t("spaces.publishing.cards.coverLabel")
                : t("spaces.publishing.cards.pointLabel")
            }}
          </span>
          <div class="flex items-center gap-0.5">
            <UiIconButton
              size="sm"
              :label="t('spaces.publishing.cards.moveLeft')"
              :disabled="selectedIndex === 0"
              @click="moveSlide(-1)"
            >
              <ChevronLeft class="size-3.5" :stroke-width="1.65" />
            </UiIconButton>
            <UiIconButton
              size="sm"
              :label="t('spaces.publishing.cards.moveRight')"
              :disabled="selectedIndex >= slides.length - 1"
              @click="moveSlide(1)"
            >
              <ChevronRight class="size-3.5" :stroke-width="1.65" />
            </UiIconButton>
            <UiIconButton
              size="sm"
              :label="t('spaces.publishing.cards.duplicateSlide')"
              @click="duplicateSlide"
            >
              <CopyPlus class="size-3.5" :stroke-width="1.6" />
            </UiIconButton>
            <UiIconButton size="sm" :label="t('common.remove')" @click="removeSlide(selectedIndex)">
              <Trash2 class="size-3.5 text-fg-danger" :stroke-width="1.6" />
            </UiIconButton>
          </div>
        </div>
        <input
          :value="currentSlide.heading"
          type="text"
          class="w-full bg-transparent text-title-sm font-semibold tracking-tight text-fg-primary placeholder:text-fg-tertiary focus:outline-none"
          :placeholder="t('spaces.publishing.cards.headingPlaceholder')"
          @input="updateCurrentSlide({ heading: ($event.target as HTMLInputElement).value })"
        />
        <textarea
          :value="currentSlide.bullets.join('\n')"
          rows="5"
          class="w-full resize-none rounded-lg bg-surface-muted/55 px-3.5 py-2.5 text-body leading-[1.68] text-fg-primary placeholder:text-fg-tertiary focus:outline-none"
          :placeholder="t('spaces.publishing.cards.bulletsPlaceholder')"
          @input="updateCurrentSlide({ bullets: ($event.target as HTMLTextAreaElement).value.split('\n') })"
        />
        <div class="flex items-center justify-between gap-3 pt-0.5">
          <input
            :value="currentSlide.footer"
            type="text"
            class="min-w-0 flex-1 bg-transparent text-caption text-fg-tertiary placeholder:text-fg-tertiary/70 focus:text-fg-primary focus:outline-none"
            :placeholder="t('spaces.publishing.cards.footerPlaceholder')"
            @input="updateCurrentSlide({ footer: ($event.target as HTMLInputElement).value })"
          />
          <button
            type="button"
            class="text-caption-sm text-fg-tertiary transition-colors hover:text-fg-primary"
            @click="autoBuildSlides"
          >
            {{ t("spaces.publishing.cards.autoBuild") }}
          </button>
        </div>
      </div>
    </template>
  </section>
</template>
