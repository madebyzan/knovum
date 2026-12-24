<script setup lang="ts">
import { ArrowLeft, Columns2, Compass, History, Layers } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPostLength } from "../../../../shared/contracts/generated/ai/SocialPostLength";
import type { SocialPostTone } from "../../../../shared/contracts/generated/ai/SocialPostTone";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import type { PublishConstraintIssue } from "../destinations/validation";
import type { SourceInclusionState } from "../draft-state";
import SpacePublishDestinations from "./SpacePublishDestinations.vue";
import SpacePublishGenerationBar from "./SpacePublishGenerationBar.vue";
import SpacePublishSources from "./SpacePublishSources.vue";

const props = defineProps<{
  selectedPlatforms: readonly SocialPlatformId[];
  activePlatform: SocialPlatformId;
  issuesByPlatform: Partial<Record<SocialPlatformId, PublishConstraintIssue[]>>;
  sources: readonly SourceInclusionState[];
  canSplitPreview: boolean;
  generating: boolean;
  streamBuffer: string;
  lastError: string | null;
}>();

const showHistory = defineModel<boolean>("showHistory", { required: true });
const showPreview = defineModel<boolean>("showPreview", { required: true });
const narrowPane = defineModel<"edit" | "preview">("narrowPane", { required: true });
const tone = defineModel<SocialPostTone>("tone", { required: true });
const length = defineModel<SocialPostLength>("length", { required: true });
const audience = defineModel<string>("audience", { required: true });
const targetLanguage = defineModel<string>("targetLanguage", { required: true });
const includeCitations = defineModel<boolean>("includeCitations", { required: true });
const customInstruction = defineModel<string>("customInstruction", { required: true });

const emit = defineEmits<{
  close: [];
  togglePlatform: [platformId: SocialPlatformId];
  selectActivePlatform: [platformId: SocialPlatformId];
  reorderSources: [fromIndex: number, toIndex: number];
  removeSource: [nodeId: string];
  addLinkedSource: [nodeId: string];
  changeSourceInclusion: [];
  openSideBrowser: [];
  generateCurrent: [];
  generateAll: [];
  cancelGeneration: [];
}>();

const { t } = useI18n();
const sourcesOpen = ref(false);

const narrowPaneOptions = computed(() => [
  { value: "edit" as const, label: t("spaces.publishing.tabs.studio") },
  { value: "preview" as const, label: t("spaces.publishing.preview.title") },
]);
</script>

<template>
  <header
    class="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-stroke-divider bg-surface-panel/95 px-3.5 backdrop-blur-md select-none"
  >
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <UiIconButton size="sm" :label="t('common.back')" tooltip @click="emit('close')">
        <ArrowLeft class="size-4" :stroke-width="1.55" />
      </UiIconButton>
      <span aria-hidden="true" class="h-4 w-px shrink-0 bg-stroke-divider" />
      <SpacePublishDestinations
        :selected-platforms="props.selectedPlatforms"
        :active-platform="props.activePlatform"
        :issues-by-platform="props.issuesByPlatform"
        @toggle="emit('togglePlatform', $event)"
        @select-active="emit('selectActivePlatform', $event)"
      />
    </div>

    <div class="flex shrink-0 items-center gap-1">
      <UiSegmentedControl
        v-if="!canSplitPreview && !showHistory"
        v-model="narrowPane"
        :options="narrowPaneOptions"
      />

      <UiPopover
        v-if="sources.length > 0"
        v-model:open="sourcesOpen"
        align="end"
        class="max-h-[65vh] w-84 overflow-y-auto p-3"
      >
        <template #trigger>
          <UiButton size="sm" variant="ghost" :title="t('spaces.publishing.sources.title')">
            <Layers class="size-3.5 text-fg-secondary" :stroke-width="1.55" />
            <span class="text-caption tabular-nums">{{ sources.length }}</span>
          </UiButton>
        </template>
        <SpacePublishSources
          :sources="sources"
          @reorder="(from, to) => emit('reorderSources', from, to)"
          @remove="emit('removeSource', $event)"
          @add-linked="emit('addLinkedSource', $event)"
          @change-inclusion="emit('changeSourceInclusion')"
        />
      </UiPopover>

      <UiIconButton
        size="sm"
        :active="showHistory"
        :label="t('spaces.publishing.tabs.history')"
        tooltip
        @click="showHistory = !showHistory"
      >
        <History class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>

      <UiIconButton
        v-if="canSplitPreview && !showHistory"
        size="sm"
        :active="showPreview"
        :label="t('spaces.publishing.preview.title')"
        tooltip
        @click="showPreview = !showPreview"
      >
        <Columns2 class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>

      <UiIconButton
        size="sm"
        :label="t('spaces.publishing.browser.tabTitle')"
        tooltip
        @click="emit('openSideBrowser')"
      >
        <Compass class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>

      <span aria-hidden="true" class="mx-1 h-4 w-px shrink-0 bg-stroke-divider" />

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
