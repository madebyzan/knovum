<script setup lang="ts">
import { Package, Server, Box } from "@lucide/vue";
import { useQuery } from "@tanstack/vue-query";
import { computed, shallowRef, watch } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { usePluginLabels } from "../../../../foundation/extensions/plugin-labels";
import type { PluginInstallation } from "../../../../shared/contracts/generated/extensions/PluginInstallation";
import type { SkillRevision } from "../../../../shared/contracts/generated/extensions/SkillRevision";
import UiSpinner from "../../../../shared/ui/UiSpinner.vue";
import { connectorQuery, skillQuery } from "../../extension-queries";
import { isAppConnector } from "../../integrations/app-connector";
import type { ExtensionDestination } from "../../navigation/extension-destination";
import ExtensionCleanupNotice from "../../presentation/ExtensionCleanupNotice.vue";
import ExtensionIdentity from "../../presentation/ExtensionIdentity.vue";
import ExtensionInspectionHeader from "../../presentation/ExtensionInspectionHeader.vue";
import SkillContents from "../../skills/presentation/SkillContents.vue";
import { exportSkillDirectory } from "../../skills/skill-directory";
import { duplicateSkill } from "../../skills/skill-operations";
import { useExtensionChanges } from "../../use-extension-changes";
import PluginActions from "./PluginActions.vue";
import PluginProvenance from "./PluginProvenance.vue";
const props = defineProps<{ plugin: PluginInstallation; busy: boolean }>();
defineEmits<{ navigate: [destination: ExtensionDestination]; toggle: []; update: []; uninstall: [] }>();
const { describePlugin, describePluginSkill } = usePluginLabels();
const label = computed(() =>
  describePlugin(
    props.plugin.source,
    props.plugin.revision.manifest.name,
    props.plugin.revision.manifest.description,
  ),
);
const skills = useQuery(skillQuery);
const changes = useExtensionChanges();
function copy(skill: SkillRevision) {
  void changes.run(() => duplicateSkill(skill.id));
}
function exportSkill(skill: SkillRevision) {
  void changes.run(() => exportSkillDirectory(skill.id));
}
const connectors = useQuery(connectorQuery);
const alertError = computed(() => skills.error.value || connectors.error.value || changes.error.value);
const ownedSkills = computed(() =>
  (skills.data.value ?? [])
    .filter((skill) => skill.pluginId === props.plugin.id)
    .map((skill) => ({
      skill,
      label: describePluginSkill(
        props.plugin.source,
        props.plugin.revision.manifest.name,
        skill.name,
        skill.description,
      ),
    })),
);
const selectedSkillId = shallowRef<string>();
const inspectedSkill = computed(() =>
  ownedSkills.value.find((entry) => entry.skill.id === selectedSkillId.value),
);
watch(
  () => props.plugin.id,
  () => {
    selectedSkillId.value = undefined;
  },
);
const ownedConnectors = computed(() =>
  (connectors.data.value ?? []).filter((connector) => connector.pluginId === props.plugin.id),
);
</script>
<template>
  <section class="space-y-6">
    <ExtensionCleanupNotice :errors="changes.data.value?.cleanupErrors ?? []" />
    <SkillContents
      v-if="inspectedSkill"
      :skill="inspectedSkill.skill"
      :display-name="inspectedSkill.label.name"
      :display-description="inspectedSkill.label.description"
      :busy="busy || changes.isPending.value"
      @back="selectedSkillId = undefined"
      @copy="copy(inspectedSkill.skill)"
      @export="exportSkill(inspectedSkill.skill)"
    />
    <template v-else>
      <ExtensionInspectionHeader
        :name="label.name"
        :description="label.description"
        :icon="Package"
        @back="$emit('navigate', { tab: 'plugins' })"
      >
        <template #status
          ><p v-if="!plugin.enabled" class="mt-2 text-caption text-fg-warning">
            {{ $t("extensions.overview.pluginPaused") }}
          </p></template
        >
        <PluginActions
          :plugin="plugin"
          :busy="busy"
          @toggle="$emit('toggle')"
          @update="$emit('update')"
          @uninstall="$emit('uninstall')"
        />
      </ExtensionInspectionHeader>
      <p v-if="alertError" role="alert" class="text-caption text-fg-danger">
        {{ getErrorMessage(alertError) }}
      </p>
      <div
        v-if="skills.isPending.value || connectors.isPending.value"
        role="status"
        class="flex items-center gap-2 text-caption text-fg-secondary"
      >
        <UiSpinner class="size-4" />{{ $t("common.loading") }}
      </div>
      <section v-if="ownedConnectors.length" class="space-y-2">
        <h3 class="border-b border-stroke-divider pb-2 text-body font-medium">
          {{ $t("extensions.connections.services") }}
          <span class="text-fg-tertiary">{{ ownedConnectors.length }}</span>
        </h3>
        <ExtensionIdentity
          v-for="connector in ownedConnectors"
          :key="connector.id"
          :name="connector.name"
          :description="connector.description"
          :icon="Server"
          @inspect="
            $emit('navigate', {
              tab: isAppConnector(connector, plugin) ? 'apps' : 'mcp',
              connectorId: connector.id,
            })
          "
        />
      </section>
      <section v-if="ownedSkills.length" class="space-y-2">
        <h3 class="border-b border-stroke-divider pb-2 text-body font-medium">
          {{ $t("extensions.overview.skills") }}
          <span class="text-fg-tertiary">{{ ownedSkills.length }}</span>
        </h3>
        <ExtensionIdentity
          v-for="{ skill, label: skillLabel } in ownedSkills"
          :key="skill.id"
          :name="skillLabel.name"
          :description="skillLabel.description"
          :icon="Box"
          :data-testid="`plugin-skill-${skill.id}`"
          :muted="!plugin.enabled"
          @inspect="selectedSkillId = skill.id"
        />
      </section>
      <PluginProvenance :plugin="plugin" />
      <p class="text-caption text-fg-secondary">{{ $t("extensions.overview.usage") }}</p>
    </template>
    <p v-if="inspectedSkill && changes.error.value" role="alert" class="text-caption text-fg-danger">
      {{ getErrorMessage(changes.error.value) }}
    </p>
  </section>
</template>
