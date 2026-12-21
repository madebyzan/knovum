<script setup lang="ts">
import { ArrowRight, Link2 } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiCheckbox from "../../../../shared/ui/UiCheckbox.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSelect, { type SelectOption } from "../../../../shared/ui/UiSelect.vue";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import type { InboxTriageSuggestion } from "../../model/inbox-triage/triage-suggestions";

defineProps<{
  item: InboxTriageSuggestion;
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
  >
    <div class="flex items-center gap-2.5">
      <UiCheckbox
        :model-value="item.selected"
        :label="item.nodeTitle"
        :disabled="disabled"
        @update:model-value="emit('toggleSelected', $event)"
      />
      <component
        :is="nodeIcon(item.nodeKind)"
        class="size-3.5 shrink-0 text-fg-tertiary"
        :stroke-width="1.6"
      />
      <div class="min-w-0 flex-1">
        <p class="truncate text-label font-medium text-fg-primary">{{ item.nodeTitle }}</p>
        <p v-if="item.matchedEvidenceTitle" class="truncate text-caption-sm text-fg-tertiary">
          {{ t("spaces.inboxTriage.matchedHint", { title: item.matchedEvidenceTitle }) }}
        </p>
      </div>
      <UiSelect
        :model-value="item.targetSpaceId"
        :label="t('spaces.inspector.targetSpace')"
        :options="destinationOptions"
        :disabled="disabled"
        :data-testid="`inbox-triage-space-${item.nodeId}`"
        size="sm"
        class="w-40 shrink-0"
        @update:model-value="emit('updateTargetSpace', $event)"
      />
      <UiIconButton
        :label="t('spaces.inboxTriage.fileOne')"
        :disabled="disabled"
        :data-testid="`inbox-triage-file-${item.nodeId}`"
        tooltip
        tooltip-side="left"
        size="sm"
        class="text-fg-tertiary hover:text-fg-primary"
        @click="emit('file')"
      >
        <ArrowRight class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </div>

    <div
      v-if="item.candidateRelation"
      class="flex items-center gap-2 pl-6.5 text-caption-sm text-fg-secondary"
    >
      <UiCheckbox
        :model-value="item.attachRelation"
        :label="item.candidateRelation.targetTitle"
        :disabled="disabled"
        class="size-3.5"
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
