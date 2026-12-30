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
 * Floating generator composer anchored in 1:1 pixel space beneath its canvas frame.
 * Mirrors SpaceConversationComposer's surface, typography, and spacing tokens with zero
 * backdrop-filter or transform-hover effects so macOS WebKit stays crisp and jitter-free.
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
  hasParameterControls,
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
      class="w-112 overflow-hidden rounded-panel border bg-surface-raised shadow-popover transition-colors duration-150 ease-standard"
      :class="
        store.picking
          ? 'border-stroke-accent'
          : 'border-stroke-strong focus-within:border-stroke-default-hover'
      "
    >
      <div
        v-if="store.picking"
        class="flex h-8 items-center gap-2 border-b border-stroke-divider bg-surface-accent-subtle pr-1.5 pl-3.5 text-caption"
        role="status"
      >
        <MousePointerClick class="size-3.5 shrink-0 text-fg-accent" :stroke-width="1.75" />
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
        class="block max-h-40 min-h-[52px] w-full resize-none overflow-y-auto border-0 bg-transparent px-3.5 pb-1.5 text-body leading-relaxed text-fg-primary outline-none placeholder:text-fg-tertiary"
        :class="slots.length ? 'pt-2' : 'pt-3'"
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
        class="flex items-center gap-1.5 px-3.5 pb-1.5 text-caption-sm text-fg-tertiary"
      >
        <Info class="size-3 shrink-0" :stroke-width="1.75" />
        <span class="min-w-0 truncate">{{ adjusted }}</span>
      </p>
      <p
        v-if="notice"
        data-generator-notice
        role="status"
        class="flex items-start gap-1.5 px-3.5 pb-1.5 text-caption text-fg-secondary"
      >
        <CircleAlert class="mt-px size-3.5 shrink-0 text-fg-warning" :stroke-width="1.75" />
        <span class="min-w-0 flex-1">{{ notice }}</span>
      </p>
      <AiReadinessNotice :readiness="readiness" class="px-3.5 pb-1.5" />

      <div class="space-y-1.5 px-2.5 pt-0.5 pb-2.5">
        <div v-if="hasParameterControls" class="flex flex-wrap items-center gap-1 px-0.5">
          <SpaceCanvasGeneratorFormat :generator="generator" />
          <SpaceCanvasGeneratorInputMode :generator="generator" />
          <SpaceCanvasGeneratorShape :generator="generator" />
        </div>

        <div class="flex min-w-0 items-center justify-between gap-2">
          <div class="flex min-w-0 flex-1 items-center gap-1">
            <UiDropdownMenu v-if="canAttach" :items="referenceMenu" side="top" align="start" :side-offset="6">
              <template #trigger>
                <UiIconButton
                  :label="t('spaces.creation.generator.references.add')"
                  tooltip
                  size="sm"
                  class="shrink-0 text-fg-secondary hover:text-fg-primary"
                >
                  <Plus class="size-3.5" :stroke-width="1.75" />
                </UiIconButton>
              </template>
            </UiDropdownMenu>
            <AiExecutionTargetField
              v-model="target"
              :purpose="kind.purpose"
              compact
              ghost
              :show-when-empty="false"
              class="max-w-56 min-w-0"
            />
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <span
              v-if="estimatedCredits !== undefined"
              data-generator-credits
              class="shrink-0 font-mono text-caption-sm text-fg-tertiary tabular-nums"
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
              @click="submit()"
            >
              <ArrowUp class="size-3.5" :stroke-width="2" />
            </UiIconButton>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
