<script setup lang="ts">
import { ArrowUp, CircleAlert, Info, MousePointerClick, Plus } from "@lucide/vue";
import { useTextareaAutosize } from "@vueuse/core";
import { computed, onMounted, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import AiReadinessNotice from "../../../../../foundation/ai/AiReadinessNotice.vue";
import { isComposing } from "../../../../../shared/dom/composition";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import AiExecutionTargetField from "../../../ai/presentation/AiExecutionTargetField.vue";
import type { CanvasGenerator } from "../canvas-generator";
import { useCanvasGeneratorStore } from "../generator-store";
import SpaceCanvasGeneratorFormat from "./SpaceCanvasGeneratorFormat.vue";
import SpaceCanvasGeneratorInputMode from "./SpaceCanvasGeneratorInputMode.vue";
import SpaceCanvasGeneratorReferences from "./SpaceCanvasGeneratorReferences.vue";
import SpaceCanvasGeneratorShape from "./SpaceCanvasGeneratorShape.vue";
import { useCanvasScreenAnchor } from "./use-canvas-screen-anchor";
import { useGeneratorComposer } from "./use-generator-composer";

/**
 * What a generator is asked, written beneath its frame: what it makes from, the prompt, the
 * output's shape, and who makes it. Mounted in 1:1 viewport pixel space and anchored imperatively
 * to the frame's bottom edge so controls render crisply without nested scale-transform jitter.
 */
const props = defineProps<{ generator: CanvasGenerator; refused: string | undefined }>();
const { t, locale } = useI18n();
const store = useCanvasGeneratorStore();
const composer = useTemplateRef<HTMLElement>("composer");
const { textarea } = useTextareaAutosize();
const {
  kind,
  frame,
  prompt,
  target,
  readiness,
  slots,
  canAttach,
  referenceMenu,
  adjusted,
  notice,
  blocked,
  ready,
  estimatedCredits,
  submitGeneration,
} = useGeneratorComposer(computed(() => props.generator));

useCanvasScreenAnchor(
  composer,
  () => ({ x: frame.value.x + frame.value.width / 2, y: frame.value.y + frame.value.height }),
  12,
);

function submit(event?: KeyboardEvent) {
  if (event && isComposing(event)) return;
  event?.preventDefault();
  submitGeneration();
}

onMounted(() => {
  if (store.takePromptFocus(props.generator.id)) textarea.value?.focus({ preventScroll: true });
});
</script>

<template>
  <div ref="composer" data-canvas-generator class="pointer-events-auto absolute top-0 left-0">
    <div
      class="w-94 rounded-panel border bg-surface-overlay shadow-popover transition-colors duration-100 ease-standard"
      :class="
        store.picking
          ? 'border-stroke-accent'
          : 'border-stroke-strong focus-within:border-stroke-default-hover'
      "
    >
      <div
        v-if="store.picking"
        class="flex h-8 items-center gap-2 rounded-t-panel border-b border-stroke-divider bg-surface-accent-subtle pr-1.5 pl-3 text-caption"
        role="status"
      >
        <MousePointerClick class="size-3.5 shrink-0 text-fg-accent" :stroke-width="1.8" />
        <span class="min-w-0 flex-1 truncate" :class="refused ? 'text-fg-warning' : 'text-fg-accent'">
          {{
            refused
              ? t("spaces.creation.generator.references.refused", { title: refused })
              : t("spaces.creation.generator.references.picking")
          }}
        </span>
        <UiButton size="sm" variant="ghost" @click="store.stopPicking()">
          {{ t("common.done") }}
        </UiButton>
      </div>
      <SpaceCanvasGeneratorReferences v-if="slots.length" :generator-id="generator.id" :slots="slots" />
      <textarea
        ref="textarea"
        v-model="prompt"
        rows="2"
        class="block max-h-36 min-h-10 w-full resize-none overflow-y-auto border-0 bg-transparent px-3 pt-2 pb-1 text-caption leading-relaxed text-fg-primary outline-none placeholder:text-fg-tertiary"
        :aria-label="t(`spaces.creation.generator.placeholder.${generator.kind}`)"
        :placeholder="t(`spaces.creation.generator.placeholder.${generator.kind}`)"
        @focus="store.stopPicking()"
        @keydown.enter.exact="submit"
        @keydown.escape="store.deactivate()"
      />
      <p
        v-if="adjusted"
        data-generator-adjusted
        role="status"
        class="flex items-center gap-1.5 px-3 pt-0.5 pb-1 text-caption-sm text-fg-tertiary"
      >
        <Info class="size-3.5 shrink-0" :stroke-width="1.7" />
        <span class="min-w-0 truncate">{{ adjusted }}</span>
      </p>
      <p
        v-if="notice"
        data-generator-notice
        role="status"
        class="flex items-start gap-1.5 px-3 pt-0.5 pb-1 text-caption text-fg-secondary"
      >
        <CircleAlert class="mt-px size-3.5 shrink-0 text-fg-warning" :stroke-width="1.8" />
        <span class="min-w-0 flex-1">{{ notice }}</span>
      </p>
      <AiReadinessNotice :readiness="readiness" class="px-3 pb-1" />
      <div class="flex min-w-0 flex-wrap items-center gap-1 px-2 pt-0.5 pb-2">
        <UiDropdownMenu v-if="canAttach" :items="referenceMenu" side="top" align="start" :side-offset="6">
          <template #trigger>
            <UiIconButton :label="t('spaces.creation.generator.references.add')" tooltip size="sm">
              <Plus class="size-3.5" :stroke-width="1.8" />
            </UiIconButton>
          </template>
        </UiDropdownMenu>
        <SpaceCanvasGeneratorFormat :generator="generator" />
        <SpaceCanvasGeneratorInputMode :generator="generator" />
        <SpaceCanvasGeneratorShape :generator="generator" />
        <div class="min-w-2 flex-1" />
        <AiExecutionTargetField
          v-model="target"
          :purpose="kind.purpose"
          compact
          ghost
          :show-when-empty="false"
          class="max-w-44 min-w-0"
        />
        <span
          v-if="estimatedCredits !== undefined"
          data-generator-credits
          class="shrink-0 px-1 font-mono text-caption-sm text-fg-tertiary tabular-nums"
          :title="t('ai.pricing.creditsEstimate', { count: estimatedCredits.toLocaleString(locale) })"
        >
          {{ t("ai.pricing.credits", { count: estimatedCredits.toLocaleString(locale) }) }}
        </span>
        <UiIconButton
          :label="blocked ?? t('spaces.creation.generator.generate')"
          :shortcut="ready ? 'Enter' : undefined"
          tooltip
          size="sm"
          :tone="ready ? 'primary' : 'neutral'"
          :class="!ready && 'rounded-full bg-surface-control text-fg-tertiary'"
          :disabled="!ready"
          data-generator-submit
          class="ml-0.5"
          @click="submit()"
        >
          <ArrowUp class="size-3.5" :stroke-width="2.1" />
        </UiIconButton>
      </div>
    </div>
  </div>
</template>
