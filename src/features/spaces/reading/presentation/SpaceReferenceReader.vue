<script setup lang="ts">
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  Crosshair,
  PanelLeft,
  X,
} from "@lucide/vue";
import { useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import SpaceReaderInspectionSurface from "./SpaceReaderInspectionSurface.vue";
import SpaceReferenceBreadcrumb from "./SpaceReferenceBreadcrumb.vue";
import SpaceSourceReaderSurface from "./SpaceSourceReaderSurface.vue";
import { useReaderSurfaceSuspension } from "./use-reader-surface-suspension";
import { useReferenceReaderState } from "./use-reference-reader-state";

const props = withDefaults(
  defineProps<{
    active?: boolean;
    overlay?: boolean;
    primaryTitle?: string | undefined;
  }>(),
  { active: true, overlay: false },
);

const emit = defineEmits<{
  focusPrimaryFromLoop: [];
  promoteToPrimary: [];
  close: [];
}>();

const { t } = useI18n();
const readerRoot = useTemplateRef<HTMLElement>("readerRoot");
const reference = useReferenceReaderState({
  readerRoot,
  onPromoteToPrimary: () => emit("promoteToPrimary"),
  onClose: () => emit("close"),
});

const { surfaceMounted } = useReaderSurfaceSuspension({
  active: () => props.active,
  onBeforeSuspend: () => reference.captureViewState(),
});
</script>

<template>
  <section
    v-if="reference.target.value"
    ref="readerRoot"
    data-reference-panel
    data-bare-key-scope
    :aria-label="t('spaces.inspector.reader.referencePanel')"
    tabindex="-1"
    class="flex h-full min-h-0 min-w-0 flex-col bg-surface-panel outline-none"
    :class="
      props.overlay
        ? 'border-l border-stroke-strong shadow-popover'
        : 'border-l border-(--knovum-window-border-color)'
    "
    @keydown="reference.onKeyDown"
  >
    <div
      v-if="props.overlay && primaryTitle"
      data-reader-ignore-selection
      class="flex h-7.5 shrink-0 items-center border-b border-stroke-divider/70 bg-surface-muted/45 px-2.5 select-none"
    >
      <button
        type="button"
        class="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-sm px-1 py-0.5 text-caption-sm text-fg-secondary transition-colors hover:bg-surface-control hover:text-fg-primary"
        :aria-label="t('spaces.space.back')"
        @click="emit('close')"
      >
        <ArrowLeft class="size-3 shrink-0" :stroke-width="1.75" aria-hidden="true" />
        <span class="truncate">{{ primaryTitle }}</span>
      </button>
    </div>

    <header
      data-reader-ignore-selection
      class="flex h-(--knovum-titlebar-height) shrink-0 items-center justify-between gap-2 border-b border-(--knovum-window-border-color) bg-surface-muted/40 px-3 select-none"
    >
      <div class="flex min-w-0 flex-1 items-center gap-1.5">
        <div v-if="reference.canBack.value || reference.canForward.value" class="flex shrink-0 items-center">
          <UiIconButton
            :label="t('spaces.space.back')"
            size="sm"
            tooltip
            :disabled="!reference.canBack.value"
            @click="reference.stepHistory(-1)"
          >
            <ChevronLeft class="size-3.5" :stroke-width="1.65" />
          </UiIconButton>
          <UiIconButton
            :label="t('spaces.space.forward')"
            size="sm"
            tooltip
            :disabled="!reference.canForward.value"
            @click="reference.stepHistory(1)"
          >
            <ChevronRight class="size-3.5" :stroke-width="1.65" />
          </UiIconButton>
        </div>
        <span
          class="shrink-0 rounded-sm border border-stroke-divider/70 bg-surface-panel/90 px-1.5 py-px text-[11px] font-medium text-fg-secondary"
        >
          {{ t("spaces.inspector.reader.referenceBadge") }}
        </span>
        <component
          :is="nodeIcon(reference.sourceNode.value.data.kind)"
          v-if="reference.sourceNode.value"
          class="size-3.5 shrink-0 text-fg-tertiary"
          :stroke-width="1.6"
        />
        <h3
          :title="reference.headerTitleTooltip.value"
          class="min-w-0 flex-1 truncate text-label font-semibold tracking-title text-fg-primary"
        >
          {{ reference.displayTitle.value }}
        </h3>
        <span
          v-if="reference.compactLocationChip.value"
          :title="reference.compactLocationChip.value"
          class="max-w-24 shrink-0 truncate rounded-sm border border-stroke-divider/60 bg-surface-panel/80 px-1.5 py-0.5 font-mono text-[11px] text-fg-secondary tabular-nums"
        >
          {{ reference.compactLocationChip.value }}
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-0.5">
        <UiIconButton
          v-if="reference.sourceNode.value"
          :label="t('spaces.inspector.reader.openAsPrimary')"
          size="sm"
          tooltip
          @click="reference.promoteToPrimary"
        >
          <PanelLeft class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
        <UiIconButton
          v-if="reference.sourceNode.value"
          :label="t('spaces.inspector.openSource')"
          size="sm"
          tooltip
          @click="reference.locateOnCanvas"
        >
          <Crosshair class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
        <UiIconButton :label="t('common.close')" size="sm" tooltip @click="emit('close')">
          <X class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
      </div>
    </header>

    <SpaceReferenceBreadcrumb
      v-if="reference.store.referenceHistory.length > 1"
      :entries="reference.store.referenceHistory"
      :active-index="reference.store.referenceHistoryIndex"
      @jump="reference.jumpHistory"
    />

    <div
      v-if="reference.store.referenceLoopCue"
      data-reference-loop-banner
      role="status"
      class="flex shrink-0 items-center justify-between gap-2 border-b border-stroke-divider bg-surface-accent-subtle/60 px-3 py-1.5 text-caption text-fg-primary"
    >
      <div class="flex min-w-0 items-center gap-1.5">
        <CornerUpLeft class="size-3.5 shrink-0 text-fg-accent" :stroke-width="1.75" aria-hidden="true" />
        <span class="truncate">
          {{
            t("spaces.inspector.reader.referenceLoopHint", {
              title: reference.store.referenceLoopCue.nodeTitle || primaryTitle || "",
            })
          }}
        </span>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <UiButton size="sm" variant="secondary" @click="emit('focusPrimaryFromLoop')">
          {{
            reference.loopLocation.value
              ? t("spaces.inspector.reader.jumpPrimaryToLocation", { location: reference.loopLocation.value })
              : t("spaces.inspector.reader.jumpPrimary")
          }}
        </UiButton>
        <UiIconButton :label="t('common.close')" size="sm" @click="reference.store.dismissReferenceLoopCue()">
          <X class="size-3" :stroke-width="1.7" />
        </UiIconButton>
      </div>
    </div>

    <div
      v-if="reference.target.value.citationState === 'stale'"
      data-reference-stale-banner
      role="status"
      class="flex shrink-0 items-center gap-2 border-b border-stroke-divider bg-surface-warning-subtle/60 px-3 py-1.5 text-caption text-fg-warning"
    >
      <AlertTriangle class="size-3.5 shrink-0" :stroke-width="1.75" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate">{{ t("spaces.inspector.reader.staleReferenceHint") }}</span>
    </div>

    <div class="relative min-h-0 flex-1 overflow-hidden select-text">
      <SpaceSourceReaderSurface
        v-if="reference.sourceNode.value && reference.readerKind.value && surfaceMounted"
        :node="reference.sourceNode.value"
        :kind="reference.readerKind.value"
        :chunks="reference.readingChunks.chunks.value"
        :loading="reference.readingChunks.loading.value"
        :recognized-pdf-pages="reference.readingChunks.recognizedPdfPages.value"
        :recognized-text="reference.readingChunks.recognizedText"
        :locator="reference.target.value.locator"
        :locate-nonce="reference.target.value.nonce"
        :quote="reference.targetQuote.value"
        :view-state="reference.target.value.viewState"
        :autoplay="false"
        :active="active"
        :visible="active"
      />
      <SpaceReaderInspectionSurface
        v-else-if="reference.sourceNode.value && !reference.readerKind.value"
        :node="reference.sourceNode.value"
      />
      <div
        v-else-if="!reference.sourceNode.value"
        data-reference-unavailable
        class="flex h-full flex-col items-center justify-center gap-3 px-6 text-center select-none"
      >
        <AlertTriangle class="size-6 text-fg-warning" :stroke-width="1.6" aria-hidden="true" />
        <div class="max-w-xs space-y-1">
          <p class="text-label font-medium text-fg-primary">
            {{ t("spaces.inspector.reader.referenceUnavailableTitle") }}
          </p>
          <p class="text-caption leading-relaxed text-fg-secondary">
            {{ t("spaces.inspector.reader.referenceUnavailableDescription") }}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <UiButton
            v-if="reference.canBack.value"
            size="sm"
            variant="secondary"
            @click="reference.stepHistory(-1)"
          >
            {{ t("spaces.space.back") }}
          </UiButton>
          <UiButton size="sm" variant="ghost" @click="emit('close')">
            {{ t("common.close") }}
          </UiButton>
        </div>
      </div>
    </div>
  </section>
</template>
