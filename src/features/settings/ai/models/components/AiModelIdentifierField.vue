<script setup lang="ts">
import { Check, ChevronDown, CircleAlert, RefreshCw, X } from "@lucide/vue";
import { useQuery } from "@tanstack/vue-query";
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from "reka-ui";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { fetchProviderModels } from "../../../../../foundation/ai/providers";
import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { ProviderModelOption } from "../../../../../shared/contracts/generated/ProviderModelOption";
import UiInput from "../../../../../shared/ui/UiInput.vue";
import UiSpinner from "../../../../../shared/ui/UiSpinner.vue";

const modelValue = defineModel<string>({ required: true });
const props = defineProps<{
  connectionId?: string | undefined;
  connectionBaseUrl?: string | undefined;
  supportsModelListing?: boolean | undefined;
  showError?: boolean | undefined;
  disabled?: boolean | undefined;
}>();
const emit = defineEmits<{ select: [option: ProviderModelOption] }>();
const { t } = useI18n();
const open = shallowRef(false);
const hasRequested = shallowRef(false);
const errorDismissed = shallowRef(false);

const canFetch = computed(() => Boolean(props.supportsModelListing && props.connectionId));
const { data, error, isFetching, refetch } = useQuery({
  queryKey: computed(() => [
    "ai",
    "provider-models",
    props.connectionId ?? "",
    props.connectionBaseUrl ?? "",
  ]),
  queryFn: () => fetchProviderModels(props.connectionId!),
  enabled: false,
  retry: false,
  staleTime: 5 * 60_000,
});

const options = computed(() => data.value ?? []);
const filtered = computed(() => {
  const query = modelValue.value.trim().toLowerCase();
  if (!query) return options.value;
  return options.value.filter(
    (option) =>
      option.id.toLowerCase().includes(query) || Boolean(option.displayName?.toLowerCase().includes(query)),
  );
});
const errorMessage = computed(() =>
  !errorDismissed.value && error.value ? getErrorMessage(error.value) : undefined,
);
const showPopover = computed(() => canFetch.value && (isFetching.value || !errorMessage.value));

watch(error, (cause) => {
  if (!cause) return;
  errorDismissed.value = false;
  open.value = false;
});

async function fetchModels() {
  if (!canFetch.value || isFetching.value) return;
  errorDismissed.value = false;
  hasRequested.value = true;
  open.value = true;
  const response = await refetch();
  if (response.error) open.value = false;
}

async function toggleOpen() {
  if (!canFetch.value) return;
  if (open.value) {
    open.value = false;
    return;
  }
  errorDismissed.value = false;
  open.value = true;
  if (!hasRequested.value && options.value.length === 0) {
    hasRequested.value = true;
    const response = await refetch();
    if (response.error) open.value = false;
  }
}

function choose(option: ProviderModelOption) {
  modelValue.value = option.id;
  emit("select", option);
  open.value = false;
}
</script>

<template>
  <div class="grid min-w-0 gap-1.5 text-caption text-fg-secondary">
    <span class="font-medium">{{ t("settings.ai.models.identifier") }}</span>
    <PopoverRoot v-model:open="open">
      <PopoverAnchor as-child>
        <div class="flex min-w-0 items-center gap-1.5">
          <UiInput
            v-model="modelValue"
            :aria-label="t('settings.ai.models.identifier')"
            :disabled="disabled"
            class="min-w-0 flex-1"
            @focus="if (options.length) open = true;"
          />
          <button
            v-if="canFetch"
            type="button"
            :aria-label="t('settings.ai.models.fetchModels')"
            :title="t('settings.ai.models.fetchModels')"
            :disabled="disabled || isFetching"
            class="rounded-control inline-flex h-(--knovum-control-height-md) w-(--knovum-control-height-md) shrink-0 items-center justify-center border border-stroke-default bg-surface-raised text-fg-secondary transition-colors hover:border-stroke-default-hover hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stroke-focus disabled:cursor-not-allowed disabled:opacity-60"
            @click="fetchModels"
          >
            <RefreshCw class="size-3.5" :class="isFetching && 'animate-spin'" />
          </button>
          <button
            v-if="canFetch"
            type="button"
            :aria-label="t('settings.ai.models.selectModel')"
            :title="t('settings.ai.models.selectModel')"
            :disabled="disabled"
            class="rounded-control inline-flex h-(--knovum-control-height-md) w-(--knovum-control-height-md) shrink-0 items-center justify-center border border-stroke-default bg-surface-raised text-fg-secondary transition-colors hover:border-stroke-default-hover hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stroke-focus disabled:cursor-not-allowed disabled:opacity-60"
            @click="toggleOpen"
          >
            <ChevronDown class="size-3.5 transition-transform duration-150" :class="open && 'rotate-180'" />
          </button>
        </div>
      </PopoverAnchor>
      <PopoverPortal>
        <PopoverContent
          v-if="showPopover"
          align="start"
          :side-offset="5"
          class="shadow-overlay z-100 max-h-56 w-(--reka-popover-trigger-width) overflow-y-auto rounded-panel border border-stroke-strong bg-surface-overlay p-1 outline-none"
          @open-auto-focus.prevent
        >
          <div
            v-if="isFetching"
            class="flex items-center justify-center gap-2 px-3 py-3 text-caption text-fg-secondary"
          >
            <UiSpinner size="sm" />
            <span>{{ t("settings.ai.models.fetchingModels") }}</span>
          </div>
          <p v-else-if="!options.length" class="px-2.5 py-2 text-caption text-fg-secondary">
            {{ t("settings.ai.models.noModelsFound") }}
          </p>
          <p v-else-if="!filtered.length" class="px-2.5 py-2 text-caption text-fg-secondary">
            {{ t("settings.ai.models.noMatchingModels") }}
          </p>
          <button
            v-for="option in filtered"
            v-else
            :key="option.id"
            type="button"
            class="rounded-control flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-caption transition-colors hover:bg-surface-control-hover focus-visible:bg-surface-control-hover focus-visible:outline-none"
            @click="choose(option)"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate font-medium text-fg-primary">{{ option.id }}</span>
              <span v-if="option.displayName" class="block truncate text-caption-sm text-fg-tertiary">
                {{ option.displayName }}
              </span>
            </span>
            <Check v-if="option.id === modelValue.trim()" class="size-3.5 shrink-0 text-fg-accent" />
          </button>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
    <span v-if="showError && !modelValue.trim()" class="text-fg-danger">{{ t("common.required") }}</span>
    <div
      v-if="errorMessage"
      role="alert"
      class="rounded-control flex items-start gap-2 border border-stroke-danger/20 bg-surface-danger-subtle px-2.5 py-2 text-caption text-fg-danger"
    >
      <CircleAlert class="mt-0.5 size-3.5 shrink-0" :stroke-width="1.75" aria-hidden="true" />
      <p class="min-w-0 flex-1 leading-relaxed break-words">{{ errorMessage }}</p>
      <button
        type="button"
        :aria-label="t('common.close')"
        class="-mr-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-fg-danger/70 transition-colors hover:bg-surface-danger-subtle-hover hover:text-fg-danger focus-visible:outline-2 focus-visible:outline-stroke-focus"
        @click="errorDismissed = true"
      >
        <X class="size-3" />
      </button>
    </div>
  </div>
</template>
