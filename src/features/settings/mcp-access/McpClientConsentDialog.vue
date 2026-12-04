<script setup lang="ts">
import { computed, onMounted, onScopeDispose, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiDialog from "../../../shared/ui/UiDialog.vue";
import UiSelect from "../../../shared/ui/UiSelect.vue";
import UiSwitch from "../../../shared/ui/UiSwitch.vue";
import type { McpClientConsentDecision } from "../contracts/generated/McpClientConsentDecision";
import { useMcpClientConsents } from "./use-mcp-client-consents";

const { t } = useI18n();
const { current, start, stop, decide } = useMcpClientConsents();
const spaceId = shallowRef("");
const allowWrite = shallowRef(false);
const deciding = shallowRef(false);
const spaceOptions = computed(() =>
  (current.value?.spaces ?? []).map((space) => ({ value: space.id, label: space.title })),
);

watch(current, (consent) => {
  spaceId.value = consent?.spaces[0]?.id ?? "";
  allowWrite.value = false;
});

onMounted(() => {
  start().catch((error: unknown) => toast.error(getErrorMessage(error)));
});
onScopeDispose(stop);

async function answer(decision: McpClientConsentDecision) {
  const consent = current.value;
  if (!consent || deciding.value) return;
  deciding.value = true;
  try {
    await decide(consent.id, decision);
  } catch (error) {
    toast.error(t("settings.mcpAccess.consent.failed"), { description: getErrorMessage(error) });
  } finally {
    deciding.value = false;
  }
}

function allow() {
  void answer({ kind: "approve", spaceId: spaceId.value, write: allowWrite.value });
}

function deny() {
  void answer({ kind: "deny" });
}

function handleOpenChange(open: boolean) {
  if (!open) deny();
}
</script>

<template>
  <UiDialog
    :open="Boolean(current)"
    :title="t('settings.mcpAccess.consent.title', { client: current?.clientName ?? '' })"
    :description="t('settings.mcpAccess.consent.description', { host: current?.redirectHost ?? '' })"
    :closable="false"
    layer="confirmation"
    @update:open="handleOpenChange"
  >
    <div class="grid gap-4">
      <UiSelect v-model="spaceId" :label="t('settings.mcpAccess.consent.space')" :options="spaceOptions" />
      <div v-if="current?.writeRequested" class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <div class="text-label font-medium text-fg-primary">
            {{ t("settings.mcpAccess.consent.write.label") }}
          </div>
          <div class="mt-0.5 text-caption text-fg-secondary">
            {{ t("settings.mcpAccess.consent.write.description") }}
          </div>
        </div>
        <UiSwitch v-model="allowWrite" :label="t('settings.mcpAccess.consent.write.label')" />
      </div>
      <p v-if="!allowWrite" class="text-caption text-fg-secondary">
        {{ t("settings.mcpAccess.consent.readOnly") }}
      </p>
    </div>
    <template #footer>
      <UiButton variant="ghost" :disabled="deciding" @click="deny">
        {{ t("settings.mcpAccess.consent.deny") }}
      </UiButton>
      <UiButton variant="primary" :disabled="deciding || !spaceId" @click="allow">
        {{ t("settings.mcpAccess.consent.allow") }}
      </UiButton>
    </template>
  </UiDialog>
</template>
