<script setup lang="ts">
import { Image, Languages, PenLine, ScanSearch, Video } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { availableExecutionTargets, type RoutingSlotKey } from "../../../../../foundation/ai/ai-execution";
import {
  EXECUTION_TARGET_TIER_GROUP_KEYS,
  resolveExecutionTargetLabel,
} from "../../../../../foundation/ai/execution-target-presentation";
import { formatTargetKey } from "../../../../../foundation/ai/target-key";
import { useExecutionCatalogQuery } from "../../../../../foundation/ai/use-execution-catalog-query";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { AiRoutingDefaults } from "../../../../../shared/contracts/generated/ai/AiRoutingDefaults";
import type { ExternalAgentSettings } from "../../../../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskTarget } from "../../../../../shared/contracts/generated/ai/TaskTarget";
import AutonomousAgentIcon from "../../../../../shared/ui/icons/AutonomousAgentIcon.vue";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";
import UiSettingsSection from "../../../../../shared/ui/UiSettingsSection.vue";
import PreferenceField from "../../../presentation/PreferenceField.vue";

const props = defineProps<{
  defaults: AiRoutingDefaults;
  connections: readonly AiConnectionSettings[];
  desktopAgents: readonly ExternalAgentSettings[];
}>();
const emit = defineEmits<{
  requestModelCreation: [purpose: RoutingPurpose];
  updateRoute: [key: RoutingSlotKey, target: TaskTarget | null];
}>();
const { t } = useI18n();
const UNASSIGNED = "__unassigned__";
const catalog = useExecutionCatalogQuery({ detectInstallations: false });

/** Six explicit capability slots (local embedding stays dedicated and is never routed here). */
const ROUTE_DEFINITIONS = [
  ["agent", "agent", AutonomousAgentIcon],
  ["writing", "writing", PenLine],
  ["translation", "translation", Languages],
  ["visualUnderstanding", "visual-understanding", ScanSearch],
  ["imageGeneration", "image-generation", Image],
  ["videoGeneration", "video-generation", Video],
] as const;

const routeRows = computed(() =>
  ROUTE_DEFINITIONS.map(([key, purpose, icon]) => ({
    key,
    purpose,
    icon,
    label: t(`settings.routing.routes.${key}.label`),
    description: t(`settings.routing.routes.${key}.description`),
    options: availableExecutionTargets(
      { connections: [...props.connections], desktopAgents: [...props.desktopAgents] },
      purpose,
    ).map((option) => ({
      value: option.value,
      target: option.target,
      group: t(EXECUTION_TARGET_TIER_GROUP_KEYS[option.tier]),
      label: resolveExecutionTargetLabel(option, catalog.data.value?.agents),
      description:
        option.tier === "desktop_agent"
          ? purpose === "image-generation" || purpose === "video-generation"
            ? t("settings.routing.externalDeliverable")
            : t("settings.routing.subscriptionAgent")
          : option.tier === "knovum_cloud"
            ? t("ai.target.knovumCloud")
            : t("settings.routing.apiModel"),
    })),
  })),
);

const routeGroups = computed(() => [
  {
    id: "settings-ai-routing",
    title: t("settings.routing.capabilities.title"),
    description: t("settings.routing.capabilities.description"),
    rows: routeRows.value.slice(0, 4),
  },
  {
    id: "settings-ai-media-routing",
    title: t("settings.routing.media.title"),
    description: t("settings.routing.media.description"),
    rows: routeRows.value.slice(4),
  },
]);

function update(key: RoutingSlotKey, value: string) {
  if (value === UNASSIGNED) {
    emit("updateRoute", key, null);
    return;
  }
  const row = routeRows.value.find((route) => route.key === key);
  const option = row?.options.find((candidate) => candidate.value === value);
  if (!option) throw new Error("AI routing target is unavailable");
  emit("updateRoute", key, { ...option.target });
}

function serializeTarget(target: AiRoutingDefaults[RoutingSlotKey]) {
  return target ? formatTargetKey(target) : UNASSIGNED;
}
</script>

<template>
  <div class="space-y-6">
    <UiSettingsSection
      v-for="group in routeGroups"
      :key="group.id"
      :id="group.id"
      tabindex="-1"
      :title="group.title"
      :description="group.description"
    >
      <PreferenceField
        v-for="row in group.rows"
        :key="row.key"
        :icon="row.icon"
        :label="row.label"
        :description="row.description"
      >
        <UiSelect
          v-if="row.options.length"
          :model-value="serializeTarget(defaults[row.key])"
          :label="row.label"
          :options="[{ value: UNASSIGNED, label: t('settings.routing.unassigned') }, ...row.options]"
          class="w-56"
          @update:model-value="update(row.key, $event)"
        />
        <UiButton v-else size="sm" variant="ghost" @click="emit('requestModelCreation', row.purpose)">
          {{ t(connections.length ? "settings.routing.noCompatibleModel" : "settings.ai.connections.add") }}
        </UiButton>
      </PreferenceField>
    </UiSettingsSection>
  </div>
</template>
