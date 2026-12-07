<script setup lang="ts">
import { ChevronDown, ChevronRight, Plus, X } from "@lucide/vue";
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import { validateExtensionId } from "../local-gateway-validation";

const props = defineProps<{
  extensionIds: readonly string[];
  busy: boolean;
}>();

const emit = defineEmits<{
  add: [extensionId: string];
  remove: [extensionId: string];
}>();

const { t } = useI18n();
const expanded = ref(props.extensionIds.length > 0);
const draft = ref("");
const errorKey = ref<string | undefined>();

watch(
  () => props.extensionIds,
  (nextIds) => {
    if (nextIds.length > 0) expanded.value = true;
    const trimmed = draft.value.trim();
    if (trimmed && nextIds.some((entry) => entry.toLowerCase() === trimmed.toLowerCase())) {
      draft.value = "";
      errorKey.value = undefined;
    }
  },
);

watch(draft, () => {
  if (errorKey.value) errorKey.value = undefined;
});

function submitAdd() {
  const verdict = validateExtensionId(draft.value, props.extensionIds);
  if (!verdict.valid) {
    errorKey.value = verdict.errorKey;
    return;
  }
  errorKey.value = undefined;
  emit("add", verdict.id);
}
</script>

<template>
  <div>
    <button
      type="button"
      data-testid="gateway-extension-allowlist-toggle"
      :aria-expanded="expanded"
      class="flex min-h-(--knovum-setting-min-height) w-full items-center justify-between gap-6 px-4 py-3 text-left transition-colors duration-100 hover:bg-surface-control-hover/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-stroke-focus"
      @click="expanded = !expanded"
    >
      <div class="min-w-0 flex-1">
        <div class="text-body-lg font-medium text-fg-primary">
          {{ t("settings.localGateway.service.extensionAllowlistLabel") }}
        </div>
        <div class="mt-0.5 max-w-xl text-caption leading-normal text-fg-secondary">
          {{ t("settings.localGateway.service.extensionAllowlistDescription") }}
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-1.5 text-caption text-fg-tertiary tabular-nums">
        <span>
          {{
            extensionIds.length > 0
              ? t(
                  "settings.localGateway.service.extensionAllowlistCount",
                  { count: extensionIds.length },
                  extensionIds.length,
                )
              : t("settings.localGateway.service.extensionAllowlistEmpty")
          }}
        </span>
        <ChevronDown v-if="expanded" class="size-3.5" aria-hidden="true" />
        <ChevronRight v-else class="size-3.5" aria-hidden="true" />
      </div>
    </button>

    <div v-if="expanded" class="space-y-2.5 border-t border-stroke-divider bg-surface-muted/50 px-4 py-3">
      <div class="flex items-center gap-2">
        <UiInput
          v-model="draft"
          size="sm"
          data-testid="gateway-extension-id-input"
          class="max-w-sm flex-1 font-mono"
          :class="errorKey ? 'border-stroke-danger focus:border-stroke-danger' : ''"
          :aria-invalid="Boolean(errorKey)"
          :disabled="busy"
          :placeholder="t('settings.localGateway.service.extensionAllowlistPlaceholder')"
          :aria-label="t('settings.localGateway.service.extensionAllowlistLabel')"
          @commit="submitAdd"
        />
        <UiButton
          size="sm"
          variant="secondary"
          data-testid="gateway-extension-id-add"
          :disabled="busy || !draft.trim()"
          @click="submitAdd"
        >
          <Plus class="size-3.5" />
          {{ t("settings.localGateway.service.extensionAllowlistAdd") }}
        </UiButton>
      </div>

      <p
        v-if="errorKey"
        role="alert"
        data-testid="gateway-extension-id-error"
        class="text-caption-sm text-fg-danger"
      >
        {{ t(errorKey) }}
      </p>

      <div v-if="extensionIds.length > 0" class="flex flex-wrap gap-1.5">
        <span
          v-for="extId in extensionIds"
          :key="extId"
          class="inline-flex h-6 items-center gap-1 rounded-md border border-stroke-default bg-surface-raised pr-1 pl-2 font-mono text-caption-sm text-fg-primary"
        >
          <span>{{ extId }}</span>
          <button
            type="button"
            class="inline-flex size-4 items-center justify-center rounded text-fg-tertiary transition-colors hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
            :disabled="busy"
            :aria-label="t('settings.localGateway.service.extensionAllowlistRemove', { id: extId })"
            :title="t('settings.localGateway.service.extensionAllowlistRemove', { id: extId })"
            @click="emit('remove', extId)"
          >
            <X class="size-3" />
          </button>
        </span>
      </div>
    </div>
  </div>
</template>
