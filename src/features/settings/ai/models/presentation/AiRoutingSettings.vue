<script setup lang="ts">
import { BookOpen, Bot, Image, Languages, PenLine, ScanSearch, ShieldAlert, Video } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { availableExecutionTargets, type RoutingSlotKey } from "../../../../../foundation/ai/ai-execution";
import { formatTargetKey } from "../../../../../foundation/ai/target-key";
import { useExecutionCatalogQuery } from "../../../../../foundation/ai/use-execution-catalog-query";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { AiRoutingDefaults } from "../../../../../shared/contracts/generated/ai/AiRoutingDefaults";
import type { ExternalAgentSettings } from "../../../../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { RouteFallbackPolicy } from "../../../../../shared/contracts/generated/ai/RouteFallbackPolicy";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskTarget } from "../../../../../shared/contracts/generated/ai/TaskTarget";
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
  updateFallbackPolicy: [policy: RouteFallbackPolicy];
}>();
const { t } = useI18n();
const UNASSIGNED = "__unassigned__";
const catalog = useExecutionCatalogQuery({ detectInstallations: false });

/** Six feature slots + global fallback (local embedding stays dedicated and is never routed here). */
const ROUTE_DEFINITIONS = [
  ["defaultTarget", undefined, Bot],
  ["agent", "agent", BookOpen],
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
    ).map(({ value, label, target }) => ({
      value,
      target,
      label:
        target.type === "agent"
          ? (catalog.data.value?.agents.find(({ kind }) => kind === target.runtimeKind)?.displayName ?? label)
          : label,
      description:
        target.type === "agent"
          ? purpose === "image-generation" || purpose === "video-generation"
            ? t("settings.routing.externalDeliverable")
            : t("settings.routing.subscriptionAgent")
          : t("settings.routing.apiModel"),
    })),
  })),
);

const routeGroups = computed(() => [
  {
    id: "settings-ai-default-route",
    title: t("settings.routing.defaults.title"),
    rows: routeRows.value.slice(0, 1),
  },
  {
    id: "settings-ai-routing",
    title: t("settings.routing.capabilities.title"),
    description: t("settings.routing.capabilities.description"),
    rows: routeRows.value.slice(1),
  },
]);

const fallbackModeOptions = computed(() => [
  {
    value: "strict",
    label: t("settings.routing.fallback.strict"),
    description: t("settings.routing.fallback.strictDescription"),
  },
  {
    value: "ordered_chain",
    label: t("settings.routing.fallback.orderedChain"),
    description: t("settings.routing.fallback.orderedChainDescription"),
  },
]);

const fallbackBackupOptions = computed(() =>
  availableExecutionTargets({ connections: [...props.connections], desktopAgents: [...props.desktopAgents] }),
);

const primaryBackupKey = computed(() => {
  if (props.defaults.fallbackPolicy.mode !== "ordered_chain") return UNASSIGNED;
  const first = props.defaults.fallbackPolicy.chain[0];
  return first ? formatTargetKey(first) : UNASSIGNED;
});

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

function updateFallbackMode(mode: string) {
  if (mode === "ordered_chain") {
    const existing =
      props.defaults.fallbackPolicy.mode === "ordered_chain" ? props.defaults.fallbackPolicy.chain : [];
    emit("updateFallbackPolicy", { mode: "ordered_chain", chain: existing });
    return;
  }
  emit("updateFallbackPolicy", { mode: "strict" });
}

function updateFallbackBackup(value: string) {
  if (value === UNASSIGNED) {
    emit("updateFallbackPolicy", { mode: "ordered_chain", chain: [] });
    return;
  }
  const option = fallbackBackupOptions.value.find((candidate) => candidate.value === value);
  if (!option) return;
  emit("updateFallbackPolicy", { mode: "ordered_chain", chain: [{ ...option.target }] });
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
          :options="[
            {
              value: UNASSIGNED,
              label: t(
                row.key === 'defaultTarget' ? 'settings.routing.unselected' : 'settings.routing.unassigned',
              ),
            },
            ...row.options,
          ]"
          class="w-52"
          @update:model-value="update(row.key, $event)"
        />
        <UiButton
          v-else
          size="sm"
          variant="ghost"
          @click="emit('requestModelCreation', row.purpose ?? 'agent')"
        >
          {{ t(connections.length ? "settings.routing.noCompatibleModel" : "settings.ai.connections.add") }}
        </UiButton>
      </PreferenceField>
    </UiSettingsSection>

    <UiSettingsSection
      id="settings-ai-fallback"
      tabindex="-1"
      :title="t('settings.routing.fallback.title')"
      :description="t('settings.routing.fallback.description')"
    >
      <PreferenceField
        :icon="ShieldAlert"
        :label="t('settings.routing.fallback.modeLabel')"
        :description="t('settings.routing.fallback.modeDescription')"
      >
        <UiSelect
          :model-value="defaults.fallbackPolicy.mode"
          :label="t('settings.routing.fallback.modeLabel')"
          :options="fallbackModeOptions"
          class="w-52"
          data-testid="fallback-policy-mode"
          @update:model-value="updateFallbackMode"
        />
      </PreferenceField>
      <PreferenceField
        v-if="defaults.fallbackPolicy.mode === 'ordered_chain'"
        :icon="Bot"
        :label="t('settings.routing.fallback.backupLabel')"
        :description="t('settings.routing.fallback.backupDescription')"
      >
        <UiSelect
          :model-value="primaryBackupKey"
          :label="t('settings.routing.fallback.backupLabel')"
          :options="[
            { value: UNASSIGNED, label: t('settings.routing.unselected') },
            ...fallbackBackupOptions.map(({ value, label }) => ({ value, label })),
          ]"
          class="w-52"
          data-testid="fallback-policy-backup"
          @update:model-value="updateFallbackBackup"
        />
      </PreferenceField>
    </UiSettingsSection>
  </div>
</template>
