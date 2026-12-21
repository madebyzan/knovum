<script setup lang="ts">
import { RotateCw } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiCheckbox from "../../../../shared/ui/UiCheckbox.vue";
import UiDialog from "../../../../shared/ui/UiDialog.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiShimmerText from "../../../../shared/ui/UiShimmerText.vue";
import UiSkeleton from "../../../../shared/ui/UiSkeleton.vue";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import SpaceInboxTriageSuggestion from "./SpaceInboxTriageSuggestion.vue";
import { useInboxTriageSession } from "./use-inbox-triage-session";

const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const session = useInboxTriageSession(open);
</script>

<template>
  <UiDialog
    v-model:open="open"
    size="wide"
    body-class="p-0"
    :title="t('spaces.inboxTriage.title')"
    :description="t('spaces.inboxTriage.description')"
  >
    <template #actions>
      <UiIconButton
        v-if="!session.loading.value && session.destinations.value.length"
        :label="t('spaces.inboxTriage.refresh')"
        :disabled="session.loading.value || session.filing.value"
        tooltip
        tooltip-side="bottom"
        size="sm"
        @click="session.refresh"
      >
        <RotateCw class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </template>

    <div data-testid="inbox-triage-dialog" class="border-t border-stroke-divider">
      <div v-if="session.loading.value" class="divide-y divide-stroke-divider">
        <div
          v-for="(entry, index) in session.previewEntries.value"
          :key="entry.nodeId"
          class="flex items-center gap-3 px-4 py-2.5"
        >
          <UiSkeleton class="size-4 shrink-0" rounded="sm" :delay-ms="index * 45" />
          <div
            class="relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-md border border-stroke-default bg-surface-raised text-fg-tertiary"
          >
            <img
              v-if="entry.previewUrl"
              :src="entry.previewUrl"
              :alt="entry.nodeTitle"
              loading="lazy"
              decoding="async"
              class="size-full object-cover object-top"
            />
            <component v-else :is="nodeIcon(entry.nodeKind)" class="size-4" :stroke-width="1.5" />
          </div>
          <div class="min-w-0 flex-1 space-y-1.5">
            <p class="truncate text-label font-medium text-fg-primary">{{ entry.nodeTitle }}</p>
            <UiSkeleton class="h-3 w-44" rounded="sm" :delay-ms="index * 45 + 40" />
          </div>
          <UiSkeleton class="h-7 w-36 shrink-0" rounded="md" :delay-ms="index * 45 + 80" />
          <div class="size-7 shrink-0" aria-hidden="true" />
        </div>
      </div>

      <div
        v-else-if="!session.destinations.value.length"
        class="flex items-center justify-center px-6 py-16 text-caption text-fg-tertiary"
      >
        {{ t("spaces.inboxTriage.noSpaces") }}
      </div>

      <div
        v-else-if="!session.suggestions.value.length"
        class="flex items-center justify-center px-6 py-16 text-caption text-fg-tertiary"
      >
        {{ t("spaces.inboxTriage.empty") }}
      </div>

      <div v-else class="divide-y divide-stroke-divider">
        <SpaceInboxTriageSuggestion
          v-for="item in session.suggestions.value"
          :key="item.nodeId"
          :item="item"
          :preview-url="session.previewUrlByNodeId.value.get(item.nodeId) ?? ''"
          :destination-options="session.destinationOptions.value"
          :disabled="session.filing.value"
          @toggle-selected="session.setSelected(item.nodeId, $event)"
          @update-target-space="session.setTargetSpace(item.nodeId, $event)"
          @toggle-attach-relation="session.setAttachRelation(item.nodeId, $event)"
          @file="session.fileItems([item])"
        />
      </div>
    </div>

    <template v-if="session.loading.value || session.suggestions.value.length" #footer>
      <div class="flex w-full items-center justify-between gap-3">
        <UiShimmerText
          v-if="session.loading.value"
          indicator="bars"
          class="text-caption"
        >
          {{ t("spaces.inboxTriage.analyzing") }}
        </UiShimmerText>
        <label
          v-else
          class="flex cursor-default items-center gap-2 text-caption text-fg-secondary select-none"
        >
          <UiCheckbox
            :model-value="session.allSelected.value"
            :label="t('common.selectAll')"
            :disabled="session.filing.value"
            class="data-[state=checked]:border-stroke-contrast data-[state=checked]:bg-surface-inverse data-[state=checked]:text-fg-inverse"
            @update:model-value="session.setAllSelected($event)"
          />
          <span class="tabular-nums">
            {{
              t(
                "spaces.inboxTriage.selectedCount",
                { count: session.selectedSuggestions.value.length },
                session.selectedSuggestions.value.length,
              )
            }}
          </span>
        </label>
        <div class="flex items-center gap-2">
          <UiButton
            size="sm"
            variant="ghost"
            :disabled="session.filing.value"
            @click="open = false"
          >
            {{ t("common.cancel") }}
          </UiButton>
          <UiButton
            size="sm"
            variant="primary"
            data-testid="inbox-triage-file-selected"
            :disabled="session.loading.value || session.filing.value || session.selectedSuggestions.value.length === 0"
            @click="session.fileItems(session.selectedSuggestions.value)"
          >
            {{
              t(
                "spaces.inboxTriage.fileSelected",
                { count: session.selectedSuggestions.value.length },
                session.selectedSuggestions.value.length,
              )
            }}
          </UiButton>
        </div>
      </div>
    </template>
  </UiDialog>
</template>
