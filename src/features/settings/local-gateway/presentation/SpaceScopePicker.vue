<script setup lang="ts">
import { TabsRoot } from "reka-ui";
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiCheckbox from "../../../../shared/ui/UiCheckbox.vue";
import UiSegmentedTabs from "../../../../shared/ui/UiSegmentedTabs.vue";
import type { GatewaySpaceOption } from "../local-gateway-operations";

const selectedSpaceIds = defineModel<string[] | null>({ required: true });

const props = defineProps<{
  spaces: readonly GatewaySpaceOption[];
  disabled?: boolean | undefined;
  errorMessage?: string | undefined;
}>();

const { t } = useI18n();
const scopeMode = computed<"all" | "selected">({
  get: () => (selectedSpaceIds.value === null ? "all" : "selected"),
  set: (next) => {
    if (next === "all") {
      selectedSpaceIds.value = null;
      return;
    }
    if (selectedSpaceIds.value !== null) return;
    const first = props.spaces[0];
    selectedSpaceIds.value = first ? [first.id] : [];
  },
});

const scopeTabs = computed(() => [
  {
    value: "all",
    label: t("settings.localGateway.scope.allSpaces"),
    disabled: props.disabled,
    testId: "gateway-scope-all",
  },
  {
    value: "selected",
    label: t("settings.localGateway.scope.selectedSpaces"),
    disabled: props.disabled || props.spaces.length === 0,
    testId: "gateway-scope-selected",
  },
]);

const selectedCount = computed(() => selectedSpaceIds.value?.length ?? 0);
const allSelected = computed(() => props.spaces.length > 0 && selectedCount.value === props.spaces.length);

// Prune archived/removed Space IDs when editing an existing client scope.
watch(
  () => props.spaces,
  (available) => {
    if (selectedSpaceIds.value === null || available.length === 0) return;
    const validIds = new Set(available.map((space) => space.id));
    const filtered = selectedSpaceIds.value.filter((id) => validIds.has(id));
    if (filtered.length !== selectedSpaceIds.value.length) {
      selectedSpaceIds.value = filtered;
    }
  },
  { immediate: true },
);

function toggleAllSpecificSpaces() {
  selectedSpaceIds.value = allSelected.value ? [] : props.spaces.map((space) => space.id);
}

function isChecked(spaceId: string): boolean {
  return selectedSpaceIds.value?.includes(spaceId) ?? false;
}

function toggleSpace(spaceId: string, checked: boolean) {
  const current = new Set(selectedSpaceIds.value ?? []);
  if (checked) current.add(spaceId);
  else current.delete(spaceId);
  selectedSpaceIds.value = [...current];
}

function displaySpaceTitle(space: GatewaySpaceOption): string {
  return space.kind === "inbox" ? t("spaces.space.inbox") : space.title;
}
</script>

<template>
  <div class="space-y-2">
    <TabsRoot v-model="scopeMode">
      <UiSegmentedTabs :label="t('settings.localGateway.scope.label')" :items="scopeTabs" />
    </TabsRoot>

    <p class="text-caption-sm text-fg-tertiary">
      {{
        scopeMode === "all"
          ? t("settings.localGateway.scope.allSpacesHint")
          : t("settings.localGateway.scope.selectedSpacesHint")
      }}
    </p>

    <div
      v-if="scopeMode === 'selected'"
      class="overflow-hidden rounded-lg border bg-surface-muted/50"
      :class="errorMessage ? 'border-stroke-danger' : 'border-stroke-default'"
    >
      <div
        class="flex items-center justify-between border-b border-stroke-divider px-3 py-1.5 text-caption-sm text-fg-tertiary"
      >
        <span class="tabular-nums">
          {{
            t("settings.localGateway.scope.selectedSummary", {
              selected: selectedCount,
              total: spaces.length,
            })
          }}
        </span>
        <button
          type="button"
          class="font-medium text-fg-secondary transition-colors hover:text-fg-primary disabled:opacity-40"
          :disabled="disabled"
          @click="toggleAllSpecificSpaces"
        >
          {{
            allSelected
              ? t("settings.localGateway.scope.clearSelection")
              : t("settings.localGateway.scope.selectAll")
          }}
        </button>
      </div>
      <div class="max-h-40 divide-y divide-stroke-divider overflow-y-auto">
        <label
          v-for="space in spaces"
          :key="space.id"
          class="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-label transition-colors hover:bg-surface-control-hover/60"
        >
          <UiCheckbox
            :model-value="isChecked(space.id)"
            :disabled="disabled"
            :label="displaySpaceTitle(space)"
            @update:model-value="(value) => toggleSpace(space.id, value)"
          />
          <span class="min-w-0 flex-1 truncate text-fg-primary">{{ displaySpaceTitle(space) }}</span>
          <span
            v-if="space.kind === 'inbox'"
            class="rounded bg-surface-control px-1.5 py-0.5 text-caption-sm text-fg-tertiary"
          >
            {{ t("settings.localGateway.scope.inboxBadge") }}
          </span>
        </label>
      </div>
    </div>

    <p v-if="errorMessage" role="alert" class="text-caption-sm text-fg-danger">
      {{ errorMessage }}
    </p>
  </div>
</template>
