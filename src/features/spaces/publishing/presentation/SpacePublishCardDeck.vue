<script setup lang="ts">
import { ChevronLeft, ChevronRight, CopyPlus, Plus, Sparkles, Trash2 } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { CardAspectRatio } from "../../../../shared/contracts/generated/spaces/CardAspectRatio";
import type { CardSlide } from "../../../../shared/contracts/generated/spaces/CardSlide";
import type { CardTemplateId } from "../../../../shared/contracts/generated/spaces/CardTemplateId";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSegmentedControl, { type SegmentedOption } from "../../../../shared/ui/UiSegmentedControl.vue";
import { CARD_TEMPLATES, buildDefaultSlidesFromMarkdown } from "../cards/card-templates";

const props = defineProps<{
  slides: readonly CardSlide[];
  templateId: CardTemplateId;
  aspect: CardAspectRatio;
  recommendedRatios?: readonly string[];
  title: string;
  bodyMarkdown: string;
  rendering: boolean;
}>();

const activeIndex = defineModel<number>("activeIndex", { required: true });

const emit = defineEmits<{
  updateSlides: [slides: CardSlide[]];
  updateTemplate: [templateId: CardTemplateId];
  updateAspect: [aspect: CardAspectRatio];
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

const aspectOptions = computed<SegmentedOption<CardAspectRatio>[]>(() => {
  const all: SegmentedOption<CardAspectRatio>[] = [
    { value: "ratio_3x4", label: "3:4" },
    { value: "ratio_4x5", label: "4:5" },
    { value: "ratio_16x9", label: "16:9" },
  ];
  const rec = props.recommendedRatios;
  if (!rec || rec.length === 0) return all;
  const filtered = all.filter((opt) => rec.includes(opt.label));
  return filtered.length > 0 ? filtered : all.slice(0, 2);
});

const TEMPLATE_SWATCHES: Record<CardTemplateId, { bg: string; fg: string; accent: string }> = {
  minimal_editorial: { bg: "#FAF8F4", fg: "#1C1A17", accent: "#C85A32" },
  warm_note: { bg: "#FFF7EB", fg: "#2C241B", accent: "#D97706" },
  dark_tech: { bg: "#11141C", fg: "#F3F4F6", accent: "#60A5FA" },
  magazine_bold: { bg: "#F4F5F7", fg: "#111111", accent: "#FF2442" },
};

const templateLabelMap: Record<CardTemplateId, string> = {
  minimal_editorial: "spaces.publishing.cards.templates.minimalEditorial",
  warm_note: "spaces.publishing.cards.templates.warmNote",
  dark_tech: "spaces.publishing.cards.templates.darkTech",
  magazine_bold: "spaces.publishing.cards.templates.magazineBold",
};

function selectSlide(idx: number) {
  selectedIndex.value = idx;
  activeIndex.value = idx;
}

function autoBuildSlides() {
  emit("updateSlides", buildDefaultSlidesFromMarkdown(props.title, props.bodyMarkdown));
  selectSlide(0);
}

function addSlide() {
  const next: CardSlide[] = [
    ...props.slides,
    {
      index: props.slides.length,
      kind: props.slides.length === 0 ? "cover" : "point",
      heading: "",
      bullets: [""],
      footer: t("spaces.publishing.cards.defaultFooter"),
    },
  ];
  emit("updateSlides", next);
  selectSlide(next.length - 1);
}

function duplicateSlide() {
  const cur = currentSlide.value;
  if (!cur) return;
  const next = [
    ...props.slides.slice(0, selectedIndex.value + 1),
    { ...cur, bullets: [...cur.bullets] },
    ...props.slides.slice(selectedIndex.value + 1),
  ].map((s, idx) => ({ ...s, index: idx }));
  emit("updateSlides", next);
  selectSlide(selectedIndex.value + 1);
}

function moveSlide(delta: -1 | 1) {
  const target = selectedIndex.value + delta;
  if (target < 0 || target >= props.slides.length) return;
  const next = [...props.slides];
  const moved = next[selectedIndex.value];
  const swapped = next[target];
  if (!moved || !swapped) return;
  next[selectedIndex.value] = swapped;
  next[target] = moved;
  emit("updateSlides", next.map((s, idx) => ({ ...s, index: idx })));
  selectSlide(target);
}

function removeSlide(idx: number) {
  const next = props.slides.filter((_, i) => i !== idx).map((s, i) => ({ ...s, index: i }));
  emit("updateSlides", next);
  selectSlide(Math.max(0, Math.min(idx, next.length - 1)));
}

function updateCurrentSlide(patch: Partial<CardSlide>) {
  emit("updateSlides", props.slides.map((s, i) => (i === selectedIndex.value ? { ...s, ...patch } : s)));
}
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <button
          v-for="tpl in CARD_TEMPLATES"
          :key="tpl.id"
          type="button"
          class="inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-caption transition-all duration-120"
          :class="
            templateId === tpl.id
              ? 'border-stroke-focus bg-surface-raised font-medium text-fg-primary shadow-control'
              : 'border-stroke-divider bg-surface-muted/50 text-fg-secondary hover:border-stroke-default hover:text-fg-primary'
          "
          @click="emit('updateTemplate', tpl.id)"
        >
          <span
            class="size-2.5 shrink-0 rounded-full ring-1 ring-black/10"
            :style="{ backgroundColor: TEMPLATE_SWATCHES[tpl.id].accent }"
          />
          <span>{{ t(templateLabelMap[tpl.id]) }}</span>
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
          <Sparkles class="size-3.5 text-fg-accent" :stroke-width="1.65" />
          <span>{{ t("spaces.publishing.cards.renderToImages") }}</span>
        </UiButton>
      </div>
    </div>

    <div v-if="slides.length === 0" class="rounded-xl bg-surface-muted/60 px-6 py-10 text-center">
      <p class="text-body font-medium text-fg-primary">{{ t("spaces.publishing.cards.title") }}</p>
      <p class="mt-1 text-caption text-fg-tertiary">{{ t("spaces.publishing.cards.emptyHint") }}</p>
      <div class="mt-4 flex items-center justify-center gap-2">
        <UiButton size="sm" variant="primary" @click="autoBuildSlides">
          <Sparkles class="size-3.5" :stroke-width="1.65" />
          <span>{{ t("spaces.publishing.cards.autoBuild") }}</span>
        </UiButton>
        <UiButton size="sm" variant="secondary" @click="addSlide">
          <Plus class="size-3.5" :stroke-width="1.65" />
          <span>{{ t("spaces.publishing.cards.addSlide") }}</span>
        </UiButton>
      </div>
    </div>

    <template v-else>
      <div class="flex items-center gap-2.5 overflow-x-auto px-1 py-2 scrollbar-none">
        <button
          v-for="(slide, idx) in slides"
          :key="idx"
          type="button"
          class="flex h-20 w-16 shrink-0 flex-col justify-between rounded-lg p-2 text-left transition-all duration-150 ease-standard"
          :style="{ backgroundColor: TEMPLATE_SWATCHES[templateId].bg, color: TEMPLATE_SWATCHES[templateId].fg }"
          :class="
            selectedIndex === idx
              ? 'outline-2 outline-offset-2 outline-stroke-focus shadow-control'
              : 'opacity-75 ring-1 ring-stroke-divider hover:opacity-100'
          "
          @click="selectSlide(idx)"
        >
          <span class="text-[9px] font-semibold tracking-wider uppercase" :style="{ color: TEMPLATE_SWATCHES[templateId].accent }">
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
            {{ String(selectedIndex + 1).padStart(2, "0") }} / {{ String(slides.length).padStart(2, "0") }}
            · {{ currentSlide.kind === "cover" ? t("spaces.publishing.cards.coverLabel") : t("spaces.publishing.cards.pointLabel") }}
          </span>
          <div class="flex items-center gap-0.5">
            <UiIconButton size="sm" :label="t('common.back')" :disabled="selectedIndex === 0" @click="moveSlide(-1)">
              <ChevronLeft class="size-3.5" :stroke-width="1.65" />
            </UiIconButton>
            <UiIconButton size="sm" :label="t('common.next')" :disabled="selectedIndex >= slides.length - 1" @click="moveSlide(1)">
              <ChevronRight class="size-3.5" :stroke-width="1.65" />
            </UiIconButton>
            <UiIconButton size="sm" :label="t('spaces.publishing.cards.duplicateSlide')" @click="duplicateSlide">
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
          <button type="button" class="text-caption-sm text-fg-tertiary transition-colors hover:text-fg-primary" @click="autoBuildSlides">
            {{ t("spaces.publishing.cards.autoBuild") }}
          </button>
        </div>
      </div>
    </template>
  </section>
</template>
