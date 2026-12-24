<script setup lang="ts">
import { ArrowLeft, Columns2, Compass, Layers } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPostLength } from "../../../../shared/contracts/generated/ai/SocialPostLength";
import type { SocialPostTone } from "../../../../shared/contracts/generated/ai/SocialPostTone";
import type { PublishSourceSummary } from "../../../../shared/contracts/generated/spaces/PublishSourceSummary";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSegmentedControl, { type SegmentedOption } from "../../../../shared/ui/UiSegmentedControl.vue";
import SpacePublishDestinations from "./SpacePublishDestinations.vue";
import SpacePublishGenerationBar from "./SpacePublishGenerationBar.vue";
import SpacePublishSources from "./SpacePublishSources.vue";

defineProps<{
  selectedPlatforms: readonly SocialPlatformId[];
  activePlatform: SocialPlatformId;
  issueCounts: Record<string, { errors: number; warnings: number }>;
  sources: readonly PublishSourceSummary[];
  includedSourceIds: readonly string[];
  hasUnsourcedSelection: boolean;
  generating: boolean;
  streamBuffer: string;
  lastError: string | null;
  isNarrowViewport: boolean;
  browserOpen: boolean;
}>();

const showPreview = defineModel<boolean>("showPreview", { required: true });
const narrowPane = defineModel<"edit" | "preview">("narrowPane", { required: true });
const tone = defineModel<SocialPostTone>("tone", { required: true });
const length = defineModel<SocialPostLength>("length", { required: true });
const audience = defineModel<string>("audience", { required: true });
const targetLanguage = defineModel<string>("targetLanguage", { required: true });
const includeCitations = defineModel<boolean>("includeCitations", { required: true });
const customInstruction = defineModel<string>("customInstruction", { required: true });

const emit = defineEmits<{
  back: [];
  togglePlatform: [platformId: SocialPlatformId];
  selectPlatform: [platformId: SocialPlatformId];
  toggleSource: [nodeId: string];
  selectAllSources: [];
  clearSources: [];
  toggleBrowser: [];
  generateCurrent: [];
  generateAll: [];
  cancelGeneration: [];
}>();

const { t } = useI18n();
const sourcesOpen = ref(false);

const narrowPaneOptions = computed<SegmentedOption<"edit" | "preview">[]>(() => [
  { value: "edit", label: t("spaces.publishing.tabs.edit") },
  { value: "preview", label: t("spaces.publishing.tabs.preview") },
]);
</script>

<template>
  <header
    class="flex h-11 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider bg-surface-panel/95 px-3 backdrop-blur-md select-none"
  >
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <UiIconButton size="sm" :label="t('common.back')" tooltip @click="emit('back')">
        <ArrowLeft class="size-3.5" :stroke-width="1.65" />
      </UiIconButton>

      <div class="h-4 w-px shrink-0 bg-stroke-divider" />

      <SpacePublishDestinations
        :selected="selectedPlatforms"
        :active-platform="activePlatform"
        :issue-counts="issueCounts"
        @toggle-platform="emit('togglePlatform', $event)"
        @select-platform="emit('selectPlatform', $event)"
      />
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      <UiPopover v-model:open="sourcesOpen" align="end" class="w-80 p-3">
        <template #trigger>
          <button
            type="button"
            class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-caption text-fg-secondary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
            :class="sourcesOpen ? 'bg-surface-control text-fg-primary' : ''"
            :title="t('spaces.publishing.sources.title')"
          >
            <Layers class="size-3.5" :stroke-width="1.55" />
            <span class="tabular-nums">{{ includedSourceIds.length }}</span>
          </button>
        </template>
        <SpacePublishSources
          :sources="sources"
          :included-ids="includedSourceIds"
          :has-unsourced-selection="hasUnsourcedSelection"
          @toggle="emit('toggleSource', $event)"
          @select-all="emit('selectAllSources')"
          @clear="emit('clearSources')"
        />
      </UiPopover>

      <UiSegmentedControl
        v-if="isNarrowViewport"
        v-model="narrowPane"
        size="sm"
        :options="narrowPaneOptions"
        :aria-label="t('spaces.publishing.tabs.preview')"
      />

      <UiIconButton
        v-else
        size="sm"
        :active="showPreview"
        :label="t('spaces.publishing.tabs.preview')"
        tooltip
        @click="showPreview = !showPreview"
      >
        <Columns2 class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>

      <UiIconButton
        size="sm"
        :active="browserOpen"
        :label="t('spaces.publishing.browser.toggle')"
        tooltip
        @click="emit('toggleBrowser')"
      >
        <Compass class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>

      <div class="mx-0.5 h-4 w-px bg-stroke-divider" />

      <SpacePublishGenerationBar
        v-model:tone="tone"
        v-model:length="length"
        v-model:audience="audience"
        v-model:target-language="targetLanguage"
        v-model:include-citations="includeCitations"
        v-model:custom-instruction="customInstruction"
        :generating="generating"
        :selected-count="selectedPlatforms.length"
        :stream-buffer="streamBuffer"
        :last-error="lastError"
        @generate-current="emit('generateCurrent')"
        @generate-all="emit('generateAll')"
        @cancel="emit('cancelGeneration')"
      />
    </div>
  </header>
</template>
