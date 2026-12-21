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
  item: InboxTriageSuggestion;
  previewUrl: string;
  destinationOptions: readonly SelectOption[];
  disabled: boolean;
}>();

const emit = defineEmits<{
  toggleSelected: [selected: boolean];
  updateTargetSpace: [spaceId: string];
  toggleAttachRelation: [attach: boolean];
  file: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    :data-testid="`inbox-triage-item-${item.nodeId}`"
    class="group flex flex-col gap-1.5 px-4 py-2.5 transition-colors duration-100 ease-standard hover:bg-surface-control-hover/40"
    :class="!item.selected && item.matchState === 'ready' && 'opacity-65'"
  >
    <div class="flex items-center gap-3">
      <UiCheckbox
        :model-value="item.selected"
        :label="item.nodeTitle"
        :disabled="disabled || !item.targetSpaceId"
        class="data-[state=checked]:border-stroke-contrast data-[state=checked]:bg-surface-inverse data-[state=checked]:text-fg-inverse"
        @update:model-value="emit('toggleSelected', $event)"
      />
      <SpaceInboxTriageThumbnail
        :preview-url="previewUrl"
        :node-kind="item.nodeKind"
        :title="item.nodeTitle"
      />
      <div class="min-w-0 flex-1">
        <p class="truncate text-label font-medium text-fg-primary">{{ item.nodeTitle }}</p>
        <UiSkeleton
          v-if="item.matchState === 'pending' && !item.manualOverride"
          class="mt-1 h-3 w-36"
          rounded="sm"
        />
        <p v-else-if="item.matchedEvidenceTitle" class="truncate text-caption-sm text-fg-tertiary">
          {{ t("spaces.inboxTriage.matchedHint", { title: item.matchedEvidenceTitle }) }}
        </p>
      </div>
      <UiSelect
        :model-value="item.targetSpaceId"
        :label="t('spaces.inspector.targetSpace')"
        :placeholder="
          item.matchState === 'pending' && !item.manualOverride
            ? t('spaces.inboxTriage.matchingTarget')
            : t('spaces.inboxTriage.selectSpace')
        "
        :options="destinationOptions"
        :disabled="disabled"
        :data-testid="`inbox-triage-space-${item.nodeId}`"
        size="sm"
        class="w-36 shrink-0 border-transparent bg-surface-control/60 hover:border-stroke-default hover:bg-surface-raised"
        @update:model-value="emit('updateTargetSpace', $event)"
      />
      <UiIconButton
        :label="t('spaces.inboxTriage.fileOne')"
        :disabled="disabled || !item.targetSpaceId"
        :data-testid="`inbox-triage-file-${item.nodeId}`"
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
      v-if="item.candidateRelation"
      class="flex items-center gap-2 pl-16 text-caption-sm text-fg-secondary"
    >
      <UiCheckbox
        :model-value="item.attachRelation"
        :label="item.candidateRelation.targetTitle"
        :disabled="disabled"
        class="size-3.5 data-[state=checked]:border-stroke-contrast data-[state=checked]:bg-surface-inverse data-[state=checked]:text-fg-inverse"
        @update:model-value="emit('toggleAttachRelation', $event)"
      />
      <Link2 class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
      <span class="truncate">
        {{
          t("spaces.inboxTriage.candidateRelation", {
            kind: item.candidateRelation.relationKind,
            title: item.candidateRelation.targetTitle,
          })
        }}
      </span>
    </div>
  </div>
</template>
