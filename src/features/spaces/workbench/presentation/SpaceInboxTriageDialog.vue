<script setup lang="ts">
import { Check, Link2, LoaderCircle, Sparkles } from "@lucide/vue";
import { computed, ref, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { KnowledgeMatchResponse } from "../../../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../../../shared/contracts/generated/spaces/QuickCaptureDestination";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDialog from "../../../../shared/ui/UiDialog.vue";
import {
  retargetInboxTriageSuggestion,
  type InboxTriageSuggestion,
} from "../../model/inbox-triage/triage-suggestions";
import {
  applyInboxTriageSuggestion,
  loadInboxTriageSuggestions,
} from "../../session/actions/inbox-triage-actions";
import { useSpaceStore } from "../../session/space-store";

const open = defineModel<boolean>("open", { required: true });

const store = useSpaceStore();
const { t } = useI18n();

const loading = shallowRef(false);
const filing = shallowRef(false);
const destinations = ref<QuickCaptureDestination[]>([]);
const suggestions = ref<InboxTriageSuggestion[]>([]);
const matchesByNodeId = shallowRef<ReadonlyMap<string, KnowledgeMatchResponse>>(new Map());

const selectedSuggestions = computed(() => suggestions.value.filter((item) => item.selected));

async function refreshSuggestions() {
  loading.value = true;
  try {
    const result = await loadInboxTriageSuggestions(store);
    destinations.value = [...result.destinations];
    suggestions.value = [...result.suggestions];
    matchesByNodeId.value = result.matchesByNodeId;
  } catch (caught) {
    toast.error(t("spaces.inboxTriage.loadFailed"), { description: getErrorMessage(caught) });
  } finally {
    loading.value = false;
  }
}

watch(
  open,
  (visible) => {
    if (visible) void refreshSuggestions();
  },
  { immediate: true },
);

function updateTargetSpace(nodeId: string, nextSpaceId: string) {
  suggestions.value = suggestions.value.map((item) =>
    item.nodeId === nodeId
      ? retargetInboxTriageSuggestion(
          item,
          nextSpaceId,
          destinations.value,
          matchesByNodeId.value.get(nodeId),
        )
      : item,
  );
}

function toggleSelected(nodeId: string) {
  suggestions.value = suggestions.value.map((item) =>
    item.nodeId === nodeId ? { ...item, selected: !item.selected } : item,
  );
}

function toggleAttachRelation(nodeId: string) {
  suggestions.value = suggestions.value.map((item) =>
    item.nodeId === nodeId ? { ...item, attachRelation: !item.attachRelation } : item,
  );
}

async function fileItems(items: readonly InboxTriageSuggestion[]) {
  if (!items.length || filing.value) return;
  filing.value = true;
  try {
    await Promise.all(items.map((item) => applyInboxTriageSuggestion(store, item)));
    const filedIds = new Set(items.map((item) => item.nodeId));
    suggestions.value = suggestions.value.filter((item) => !filedIds.has(item.nodeId));
    toast.success(t("spaces.inboxTriage.filedCount", { count: items.length }, items.length));
    if (!suggestions.value.length) open.value = false;
  } catch (caught) {
    toast.error(t("spaces.inboxTriage.fileFailed"), { description: getErrorMessage(caught) });
  } finally {
    filing.value = false;
  }
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    size="wide"
    class="max-w-3xl"
    :title="t('spaces.inboxTriage.title')"
    :description="t('spaces.inboxTriage.description')"
  >
    <div data-testid="inbox-triage-dialog" class="flex max-h-[520px] min-h-56 flex-col gap-3">
      <div
        v-if="loading"
        class="flex flex-1 items-center justify-center gap-2 text-caption text-fg-secondary"
      >
        <LoaderCircle class="size-4 animate-spin text-fg-accent" />
        <span>{{ t("spaces.inboxTriage.analyzing") }}</span>
      </div>

      <div
        v-else-if="!destinations.length"
        class="flex flex-1 items-center justify-center text-caption text-fg-tertiary"
      >
        {{ t("spaces.inboxTriage.noSpaces") }}
      </div>

      <div
        v-else-if="!suggestions.length"
        class="flex flex-1 items-center justify-center text-caption text-fg-tertiary"
      >
        {{ t("spaces.inboxTriage.empty") }}
      </div>

      <div v-else class="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        <div
          v-for="item in suggestions"
          :key="item.nodeId"
          :data-testid="`inbox-triage-item-${item.nodeId}`"
          class="flex flex-col gap-2 rounded-lg border border-stroke-default bg-surface-raised p-3"
        >
          <div class="flex items-center gap-2.5">
            <input
              type="checkbox"
              :checked="item.selected"
              :aria-label="item.nodeTitle"
              class="size-4 rounded border-stroke-strong accent-surface-accent"
              @change="toggleSelected(item.nodeId)"
            />
            <div class="min-w-0 flex-1">
              <p class="truncate text-label font-medium text-fg-primary">{{ item.nodeTitle }}</p>
              <p v-if="item.matchedEvidenceTitle" class="truncate text-caption-sm text-fg-tertiary">
                {{ t("spaces.inboxTriage.matchedHint", { title: item.matchedEvidenceTitle }) }}
              </p>
            </div>
            <select
              :value="item.targetSpaceId"
              :data-testid="`inbox-triage-space-${item.nodeId}`"
              class="h-7 max-w-44 rounded-md border border-stroke-default bg-surface-panel px-2 text-caption text-fg-primary outline-none focus:border-stroke-accent"
              @change="updateTargetSpace(item.nodeId, ($event.target as HTMLSelectElement).value)"
            >
              <option v-for="dest in destinations" :key="dest.spaceId" :value="dest.spaceId">
                {{ dest.title }}
              </option>
            </select>
            <UiButton
              size="sm"
              variant="secondary"
              :disabled="filing"
              :data-testid="`inbox-triage-file-${item.nodeId}`"
              @click="fileItems([item])"
            >
              <Check class="size-3.5" />
              {{ t("spaces.inboxTriage.fileOne") }}
            </UiButton>
          </div>

          <label
            v-if="item.candidateRelation"
            class="flex cursor-pointer items-center gap-2 pl-6.5 text-caption-sm text-fg-secondary"
          >
            <input
              type="checkbox"
              :checked="item.attachRelation"
              class="size-3.5 rounded border-stroke-strong accent-surface-accent"
              @change="toggleAttachRelation(item.nodeId)"
            />
            <Link2 class="size-3 shrink-0 text-fg-accent" />
            <span class="truncate">
              {{
                t("spaces.inboxTriage.candidateRelation", {
                  kind: item.candidateRelation.relationKind,
                  title: item.candidateRelation.targetTitle,
                })
              }}
            </span>
          </label>
        </div>
      </div>

      <footer
        v-if="!loading && suggestions.length"
        class="flex shrink-0 items-center justify-between border-t border-stroke-divider pt-3"
      >
        <span class="text-caption text-fg-tertiary tabular-nums">
          {{
            t(
              "spaces.inboxTriage.selectedCount",
              { count: selectedSuggestions.length },
              selectedSuggestions.length,
            )
          }}
        </span>
        <div class="flex items-center gap-2">
          <UiButton size="sm" variant="ghost" :disabled="filing" @click="refreshSuggestions">
            <Sparkles class="size-3.5" />
            {{ t("spaces.inboxTriage.refresh") }}
          </UiButton>
          <UiButton
            size="sm"
            variant="primary"
            data-testid="inbox-triage-file-selected"
            :disabled="filing || selectedSuggestions.length === 0"
            @click="fileItems(selectedSuggestions)"
          >
            {{
              t(
                "spaces.inboxTriage.fileSelected",
                { count: selectedSuggestions.length },
                selectedSuggestions.length,
              )
            }}
          </UiButton>
        </div>
      </footer>
    </div>
  </UiDialog>
</template>
