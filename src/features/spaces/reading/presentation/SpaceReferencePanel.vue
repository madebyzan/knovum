<script setup lang="ts">
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  Crosshair,
  PanelLeft,
  X,
} from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import SpaceReaderInfoSurface from "./SpaceReaderInfoSurface.vue";
import SpaceReferenceBreadcrumb from "./SpaceReferenceBreadcrumb.vue";
import SpaceSourceReaderSurface from "./SpaceSourceReaderSurface.vue";
import { useReferencePanelState } from "./use-reference-panel-state";

const props = withDefaults(
  defineProps<{
    overlay?: boolean;
    primaryTitle?: string | undefined;
    primaryLocation?: string | undefined;
  }>(),
  { overlay: false },
);

const emit = defineEmits<{
  focusPrimary: [];
  focusPrimaryFromLoop: [];
  promoteToPrimary: [];
  close: [];
}>();

const { t } = useI18n();
const panel = useReferencePanelState({
  onPromoteToPrimary: () => emit("promoteToPrimary"),
  onClose: () => emit("close"),
});
</script>

<template>
  <section
    v-if="panel.target.value"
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
    @keydown="panel.onKeyDown"
  >
    <header
      data-reader-ignore-selection
      class="flex h-(--knovum-titlebar-height) shrink-0 items-center justify-between gap-2 border-b border-(--knovum-window-border-color) bg-surface-panel px-2.5 select-none"
    >
      <div class="flex min-w-0 flex-1 items-center gap-1.5">
        <div class="flex shrink-0 items-center">
          <UiIconButton
            :label="t('spaces.space.back')"
            size="sm"
            tooltip
            :disabled="!panel.canBack.value"
            @click="panel.stepHistory(-1)"
          >
            <ChevronLeft class="size-3.5" :stroke-width="1.65" />
          </UiIconButton>
          <UiIconButton
            :label="t('spaces.space.forward')"
            size="sm"
            tooltip
            :disabled="!panel.canForward.value"
            @click="panel.stepHistory(1)"
          >
            <ChevronRight class="size-3.5" :stroke-width="1.65" />
          </UiIconButton>
        </div>
        <span
          class="shrink-0 rounded-sm bg-surface-accent-subtle px-1.5 py-0.5 text-caption-sm font-medium text-fg-accent"
        >
          {{ t("spaces.inspector.reader.referenceBadge") }}
        </span>
        <component
          :is="nodeIcon(panel.sourceNode.value.data.kind)"
          v-if="panel.sourceNode.value"
          class="size-3.5 shrink-0 text-fg-tertiary"
          :stroke-width="1.6"
        />
        <h3 :title="panel.displayTitle.value" class="min-w-0 truncate text-label font-medium text-fg-primary">
          {{ panel.displayTitle.value }}
        </h3>
        <span
          v-if="panel.locationChip.value"
          class="shrink-0 rounded-sm bg-surface-control px-1.5 py-0.5 font-mono text-caption-sm text-fg-secondary tabular-nums"
        >
          {{ panel.locationChip.value }}
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-0.5">
        <UiIconButton
          v-if="panel.sourceNode.value"
          :label="t('spaces.inspector.reader.openAsPrimary')"
          size="sm"
          tooltip
          @click="panel.promoteToPrimary"
        >
          <PanelLeft class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
        <UiIconButton
          v-if="panel.sourceNode.value"
          :label="t('spaces.inspector.openSource')"
          size="sm"
          tooltip
          @click="panel.locateOnCanvas"
        >
          <Crosshair class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
        <UiIconButton :label="t('common.close')" size="sm" tooltip @click="emit('close')">
          <X class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
      </div>
    </header>

    <SpaceReferenceBreadcrumb
      :entries="panel.store.referenceHistory"
      :active-index="panel.store.referenceHistoryIndex"
      :primary-title="primaryTitle"
      :primary-location="primaryLocation"
      @jump="panel.jumpHistory"
      @focus-primary="emit('focusPrimary')"
    />

    <div
      v-if="panel.store.referenceLoopCue"
      data-reference-loop-banner
      role="status"
      class="flex shrink-0 items-center justify-between gap-2 border-b border-stroke-divider bg-surface-accent-subtle/60 px-3 py-1.5 text-caption text-fg-primary"
    >
      <div class="flex min-w-0 items-center gap-1.5">
        <CornerUpLeft class="size-3.5 shrink-0 text-fg-accent" :stroke-width="1.75" aria-hidden="true" />
        <span class="truncate">
          {{
            t("spaces.inspector.reader.referenceLoopHint", {
              title: panel.store.referenceLoopCue.nodeTitle || primaryTitle || "",
            })
          }}
        </span>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <UiButton size="sm" variant="secondary" @click="emit('focusPrimaryFromLoop')">
          {{
            panel.loopLocation.value
              ? t("spaces.inspector.reader.jumpPrimaryToLocation", { location: panel.loopLocation.value })
              : t("spaces.inspector.reader.jumpPrimary")
          }}
        </UiButton>
        <UiIconButton :label="t('common.close')" size="sm" @click="panel.store.dismissReferenceLoopCue()">
          <X class="size-3" :stroke-width="1.7" />
        </UiIconButton>
      </div>
    </div>

    <div
      v-if="panel.target.value.citationState === 'stale'"
      data-reference-stale-banner
      role="status"
      class="flex shrink-0 items-center gap-2 border-b border-stroke-divider bg-surface-warning-subtle/60 px-3 py-1.5 text-caption text-fg-warning"
    >
      <AlertTriangle class="size-3.5 shrink-0" :stroke-width="1.75" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate">{{ t("spaces.inspector.reader.staleReferenceHint") }}</span>
    </div>

    <div class="relative min-h-0 flex-1 overflow-hidden select-text">
      <SpaceSourceReaderSurface
        v-if="panel.sourceNode.value && panel.readerKind.value"
        :node="panel.sourceNode.value"
        :kind="panel.readerKind.value"
        :chunks="panel.readingChunks.chunks.value"
        :loading="panel.readingChunks.loading.value"
        :recognized-pdf-pages="panel.readingChunks.recognizedPdfPages.value"
        :recognized-text="panel.readingChunks.recognizedText"
        :locator="panel.target.value.locator"
        :locate-nonce="panel.target.value.nonce"
        :quote="panel.targetQuote.value"
        :view-state="panel.target.value.viewState"
        :autoplay="false"
        :visible="true"
      />
      <SpaceReaderInfoSurface v-else-if="panel.sourceNode.value" :node="panel.sourceNode.value" />
      <div
        v-else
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
          <UiButton v-if="panel.canBack.value" size="sm" variant="secondary" @click="panel.stepHistory(-1)">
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
