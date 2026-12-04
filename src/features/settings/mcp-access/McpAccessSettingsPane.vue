<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import UiCopyButton from "../../../shared/ui/UiCopyButton.vue";
import UiNumberField from "../../../shared/ui/UiNumberField.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import UiSwitch from "../../../shared/ui/UiSwitch.vue";
import PreferenceField from "../components/PreferenceField.vue";
import SettingsLoadFailure from "../components/SettingsLoadFailure.vue";
import McpConnectedClients from "./McpConnectedClients.vue";
import { useMcpClientAccess } from "./use-mcp-client-access";

const MIN_PORT = 1024;
const MAX_PORT = 65535;

const { t } = useI18n();
const { query, update, revoke } = useMcpClientAccess();
const access = computed(() => query.data.value);
const saving = shallowRef(false);
const portDraft = shallowRef<number>();
const connectCommand = computed(() =>
  access.value ? `claude mcp add --transport http knovum ${access.value.endpoint}` : "",
);

watch(
  () => access.value?.port,
  (port) => {
    portDraft.value = port;
  },
  { immediate: true },
);

async function save(enabled: boolean, port: number) {
  if (saving.value) return;
  saving.value = true;
  try {
    await update(enabled, port);
  } catch (error) {
    toast.error(t("settings.mcpAccess.saveFailed"), { description: getErrorMessage(error) });
  } finally {
    saving.value = false;
  }
}

function setEnabled(enabled: boolean) {
  if (!access.value) return;
  void save(enabled, access.value.port);
}

function commitPort() {
  const port = portDraft.value;
  if (!access.value || port === undefined || port === access.value.port) return;
  if (port < MIN_PORT || port > MAX_PORT) {
    portDraft.value = access.value.port;
    return;
  }
  void save(access.value.enabled, port);
}
</script>

<template>
  <SettingsLoadFailure
    v-if="query.isError.value"
    :message="getErrorMessage(query.error.value)"
    :can-reset="false"
    @retry="query.refetch()"
  />
  <div v-else-if="access" class="grid gap-5" :aria-busy="saving">
    <p class="max-w-2xl text-body text-fg-secondary">{{ t("settings.mcpAccess.description") }}</p>
    <UiSettingsSection>
      <PreferenceField
        id="settings-mcp-access"
        tabindex="-1"
        :label="t('settings.mcpAccess.enabled.label')"
        :description="t('settings.mcpAccess.enabled.description')"
      >
        <UiSwitch
          :model-value="access.enabled"
          :label="t('settings.mcpAccess.enabled.label')"
          :disabled="saving"
          @update:model-value="setEnabled"
        />
      </PreferenceField>
      <PreferenceField
        :label="t('settings.mcpAccess.port.label')"
        :description="t('settings.mcpAccess.port.description')"
      >
        <div class="w-24" @focusout="commitPort" @keydown.enter="commitPort">
          <UiNumberField
            v-model="portDraft"
            size="sm"
            :min="MIN_PORT"
            :max="MAX_PORT"
            :format-options="{ useGrouping: false }"
            :disabled="saving"
          />
        </div>
      </PreferenceField>
      <div
        v-if="access.listenError"
        role="alert"
        class="border-b border-stroke-warning/30 bg-surface-warning-subtle px-4 py-3 text-caption text-fg-warning"
      >
        {{ t("settings.mcpAccess.listenFailed", { error: access.listenError }) }}
      </div>
      <PreferenceField
        v-if="access.enabled"
        :label="t('settings.mcpAccess.connect.label')"
        :description="t('settings.mcpAccess.connect.description')"
      >
        <div class="flex items-center gap-1">
          <code class="max-w-80 truncate rounded-md bg-surface-muted px-2 py-1 font-mono text-caption">
            {{ connectCommand }}
          </code>
          <UiCopyButton :text="connectCommand" />
        </div>
      </PreferenceField>
    </UiSettingsSection>
    <McpConnectedClients :clients="access.clients" :revoke-client="revoke" />
  </div>
</template>
