<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { computed, onBeforeUnmount, onScopeDispose, reactive } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import {
  cancelConnectorAuthorization,
  connectConnector,
  disconnectConnector,
} from "../../../../foundation/extensions/connector-operations";
import { accountQuery } from "../../../../foundation/extensions/extension-query";
import { useSettingsLeaveContext } from "../../../../foundation/lifecycle/use-settings-leave-context";
import type { ConnectorDefinition } from "../../../../shared/contracts/generated/extensions/ConnectorDefinition";
import { confirmAction } from "../../../../shared/ui/confirm-action";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiSecretInput from "../../../../shared/ui/UiSecretInput.vue";
import { useExtensionChanges } from "../../use-extension-changes";

/**
 * Connecting a service. A service is connected once, so this is a single action rather than a
 * list: there is nothing to name, nothing to pick and nothing to bind afterwards.
 */
const props = defineProps<{ connector: ConnectorDefinition }>();
const { t } = useI18n();
const changes = useExtensionChanges();
const busy = changes.isPending;
const query = useQuery(accountQuery);
const fields = reactive<Record<string, string>>({});
const error = computed(() => (changes.error.value ? getErrorMessage(changes.error.value) : ""));
const account = computed(() =>
  (query.data.value ?? []).find(({ connectorId }) => connectorId === props.connector.id),
);
const names = computed(() =>
  props.connector.authorization.type === "bearer"
    ? ["token"]
    : props.connector.authorization.type === "secret_fields"
      ? props.connector.authorization.names
      : [],
);
const canConnect = computed(() => !busy.value && names.value.every((name) => Boolean(fields[name]?.trim())));
const connected = computed(() => Boolean(account.value?.enabled));
const unregister = useSettingsLeaveContext().register({
  async prepare() {
    if (busy.value) return false;
    if (!Object.values(fields).some(Boolean)) return true;
    return confirmAction({
      title: t("extensions.accounts.discard.title"),
      description: t("extensions.accounts.discard.description"),
      confirmLabel: t("common.discardChanges"),
      danger: true,
    });
  },
  finalize: clear,
});
onScopeDispose(unregister);
function clear() {
  for (const name of Object.keys(fields)) delete fields[name];
}
onBeforeUnmount(clear);

async function connect() {
  if (!canConnect.value) return;
  const secretFields = Object.fromEntries(names.value.map((name) => [name, fields[name] ?? ""]));
  clear();
  await changes.run(async () => {
    await connectConnector(props.connector.id, secretFields);
  });
  for (const name of Object.keys(secretFields)) delete secretFields[name];
}

async function disconnect() {
  if (busy.value) return;
  clear();
  await changes.run(() => disconnectConnector(props.connector.id));
}

async function cancel() {
  await changes.run(() => cancelConnectorAuthorization(props.connector.id));
}
</script>

<template>
  <form class="space-y-3" data-testid="connector-authorization" @submit.prevent="connect">
    <p v-if="account" class="text-caption break-all text-fg-secondary">{{ account.resource }}</p>
    <p class="text-caption" :class="connected ? 'text-fg-secondary' : 'text-fg-warning'">
      {{
        $t(
          account?.cleanupPending
            ? "extensions.accounts.cleanupPending"
            : connected
              ? "extensions.accounts.authorized"
              : "extensions.accounts.required",
        )
      }}
    </p>
    <p v-if="account?.issuer" class="text-caption text-fg-secondary">
      {{ account.issuer }} · {{ account.scopes.join(" ") }}
    </p>
    <label v-for="name in names" :key="name" class="block space-y-1.5 text-caption text-fg-secondary"
      >{{ name
      }}<UiSecretInput
        :model-value="fields[name] ?? ''"
        :aria-label="name"
        :disabled="busy"
        @update:model-value="fields[name] = $event"
    /></label>
    <p v-if="busy" role="status" class="text-caption text-fg-secondary">
      {{ $t("extensions.accounts.pending") }}
    </p>
    <p v-if="error" role="alert" class="text-caption text-fg-danger">{{ error }}</p>
    <div class="flex gap-2">
      <UiButton
        type="submit"
        size="sm"
        :variant="connected ? 'ghost' : 'primary'"
        :disabled="!canConnect"
        data-testid="connect-connector"
        >{{ $t(connected ? "extensions.accounts.reconnect" : "extensions.accounts.connect") }}</UiButton
      >
      <UiButton
        v-if="busy && connector.authorization.type === 'oauth'"
        size="sm"
        variant="ghost"
        @click="cancel"
        >{{ $t("common.cancel") }}</UiButton
      >
      <UiButton
        v-if="account"
        size="sm"
        variant="dangerSubtle"
        :disabled="busy"
        data-testid="disconnect-connector"
        @click="disconnect"
        >{{ $t("extensions.accounts.disconnect") }}</UiButton
      >
    </div>
  </form>
</template>
