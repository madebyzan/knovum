<script setup lang="ts">
import { ArrowRight, Link2 } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiCheckbox from "../../../../shared/ui/UiCheckbox.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSelect, { type SelectOption } from "../../../../shared/ui/UiSelect.vue";
import UiSkeleton from "../../../../shared/ui/UiSkeleton.vue";
import type { InboxTriageSuggestion } from "../../model/inbox-triage/triage-suggestions";
import SpaceInboxTriageThumbnail from "./SpaceInboxTriageThumbnail.vue";

defineProps<{
  suggestion: InboxTriageSuggestion;
  previewUrl: string;
  destinationOptions: readonly SelectOption[];
  disabled: boolean;
}>();

const emit = defineEmits<{
  updateSelected: [selected: boolean];
  updateTargetSpace: [spaceId: string];
  updateAttachRelation: [attach: boolean];
  file: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    :data-testid="`inbox-triage-item-${suggestion.nodeId}`"
    class="group flex flex-col gap-1.5 px-4 py-2.5 transition-colors duration-100 ease-standard hover:bg-surface-control-hover/40"
    :class="!suggestion.selected && suggestion.matchState === 'ready' && 'opacity-65'"
  >
    <div class="flex items-center gap-3">
      <UiCheckbox
        :model-value="suggestion.selected"
        :label="suggestion.nodeTitle"
        :disabled="disabled || !suggestion.targetSpaceId"
        class="data-[state=checked]:border-stroke-contrast data-[state=checked]:bg-surface-inverse data-[state=checked]:text-fg-inverse"
        @update:model-value="emit('updateSelected', $event)"
      />
      <SpaceInboxTriageThumbnail
        :preview-url="previewUrl"
        :node-kind="suggestion.nodeKind"
        :title="suggestion.nodeTitle"
      />
      <div class="min-w-0 flex-1">
        <p class="truncate text-label font-medium text-fg-primary">{{ suggestion.nodeTitle }}</p>
        <UiSkeleton
          v-if="suggestion.matchState === 'pending' && !suggestion.manuallyOverridden"
          class="mt-1 h-3 w-36"
          rounded="sm"
        />
        <p v-else-if="suggestion.matchedEvidenceTitle" class="truncate text-caption-sm text-fg-tertiary">
          {{ t("spaces.inboxTriage.matchedHint", { title: suggestion.matchedEvidenceTitle }) }}
        </p>
      </div>
      <UiSelect
        :model-value="suggestion.targetSpaceId"
        :label="t('spaces.inspector.targetSpace')"
        :placeholder="
          suggestion.matchState === 'pending' && !suggestion.manuallyOverridden
            ? t('spaces.inboxTriage.matchingTarget')
            : t('spaces.inboxTriage.selectSpace')
        "
        :options="destinationOptions"
        :disabled="disabled"
        :data-testid="`inbox-triage-space-${suggestion.nodeId}`"
        size="sm"
        class="w-36 shrink-0"
        @update:model-value="emit('updateTargetSpace', $event)"
      />
      <UiIconButton
        :label="t('spaces.inboxTriage.fileOne')"
        :disabled="disabled || !suggestion.targetSpaceId"
        :data-testid="`inbox-triage-file-${suggestion.nodeId}`"
        tooltip
        tooltip-side="left"
        size="sm"
        class="text-fg-tertiary opacity-0 transition-opacity duration-100 group-hover:opacity-100 hover:text-fg-primary focus-visible:opacity-100"
        @click="emit('file')"
      >
        <ArrowRight class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </div>

    <div
      v-if="suggestion.candidateRelation"
      class="flex items-center gap-2 pl-16 text-caption-sm text-fg-secondary"
    >
      <UiCheckbox
        :model-value="suggestion.shouldAttachRelation"
        :label="suggestion.candidateRelation.targetTitle"
        :disabled="disabled"
        class="size-3.5 data-[state=checked]:border-stroke-contrast data-[state=checked]:bg-surface-inverse data-[state=checked]:text-fg-inverse"
        @update:model-value="emit('updateAttachRelation', $event)"
      />
      <Link2 class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
      <span class="truncate">
        {{
          t("spaces.inboxTriage.candidateRelation", {
            kind: suggestion.candidateRelation.relationKind,
            title: suggestion.candidateRelation.targetTitle,
          })
        }}
      </span>
    </div>
  </div>
</template>
