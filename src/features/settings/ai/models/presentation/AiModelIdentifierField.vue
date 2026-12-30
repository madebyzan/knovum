<script setup lang="ts">
import { ChevronDown, CircleAlert, RefreshCw, X } from "@lucide/vue";
import { useQuery } from "@tanstack/vue-query";
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { ProviderModelOption } from "../../../../../shared/contracts/generated/ai/ProviderModelOption";
import { POPOVER_SURFACE_CLASSES, POPUP_ANIMATE_CLASSES } from "../../../../../shared/ui/ui-classes";
import UiTooltip from "../../../../../shared/ui/UiTooltip.vue";
import { fetchProviderModels } from "../../providers";
import AiModelOptions from "./AiModelOptions.vue";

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
/** The saved identifier is not a search: the full list stands until the person types. */
const query = shallowRef("");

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
  const needle = query.value.trim().toLowerCase();
  if (!needle) return options.value;
  return options.value.filter(
    (option) =>
      option.id.toLowerCase().includes(needle) || Boolean(option.displayName?.toLowerCase().includes(needle)),
  );
});
const errorMessage = computed(() =>
  !errorDismissed.value && error.value ? getErrorMessage(error.value) : undefined,
);
const showPopover = computed(() => canFetch.value && (isFetching.value || !errorMessage.value));

/** Every opening starts from the whole list; a model that is already chosen is still a model. */
watch(open, (isOpen) => {
  if (!isOpen) return;
  query.value = "";
  errorDismissed.value = false;
  if (error.value || (!hasRequested.value && options.value.length === 0)) void requestModels();
});

async function requestModels() {
  const response = await refetch();
  if (response.error) {
    open.value = false;
    return;
  }
  hasRequested.value = true;
}

function fetchModels() {
  if (!canFetch.value || isFetching.value) return;
  errorDismissed.value = false;
  open.value = true;
  void requestModels();
}

function onIdentifierInput() {
  if (open.value) query.value = modelValue.value;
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
        <div
          class="flex h-(--knovum-control-height-md) min-w-0 items-center rounded-md border border-stroke-default bg-surface-raised transition-colors duration-100 ease-standard focus-within:border-stroke-focus hover:border-stroke-strong"
          :class="disabled && 'opacity-40'"
        >
          <input
            v-model="modelValue"
            :aria-label="t('settings.ai.models.identifier')"
            :disabled="disabled"
            class="h-full min-w-0 flex-1 rounded-md border-0 bg-transparent px-2.5 text-label text-fg-primary outline-none placeholder:text-fg-tertiary disabled:cursor-not-allowed"
            @input="onIdentifierInput"
            @keydown.down.prevent="open = true"
            @keydown.escape="open = false"
          />
          <div v-if="canFetch" class="flex shrink-0 items-center gap-0.5 pr-1">
            <UiTooltip :text="t('settings.ai.models.fetchModels')" side="top">
              <button
                type="button"
                :aria-label="t('settings.ai.models.fetchModels')"
                :disabled="disabled || isFetching"
                class="grid size-6 place-items-center rounded-sm text-fg-tertiary transition-colors duration-100 ease-standard hover:bg-surface-control-hover hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:outline-none focus-visible:ring-inset active:bg-surface-control-pressed disabled:pointer-events-none disabled:opacity-40"
                @click="fetchModels"
              >
                <RefreshCw class="size-3.5" :class="isFetching && 'animate-spin'" />
              </button>
            </UiTooltip>
            <PopoverTrigger as-child>
              <UiTooltip :text="t('settings.ai.models.selectModel')" side="top" :disabled="open">
                <button
                  type="button"
                  :aria-label="t('settings.ai.models.selectModel')"
                  :disabled="disabled"
                  class="grid size-6 place-items-center rounded-sm text-fg-tertiary transition-colors duration-100 ease-standard hover:bg-surface-control-hover hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:outline-none focus-visible:ring-inset active:bg-surface-control-pressed disabled:pointer-events-none disabled:opacity-40"
                  @pointerdown.prevent
                >
                  <ChevronDown
                    class="size-3.5 transition-transform duration-150"
                    :class="open && 'rotate-180'"
                  />
                </button>
              </UiTooltip>
            </PopoverTrigger>
          </div>
        </div>
      </PopoverAnchor>
      <PopoverPortal>
        <PopoverContent
          v-if="showPopover"
          align="start"
          :side-offset="5"
          :collision-padding="8"
          avoid-collisions
          :class="[POPOVER_SURFACE_CLASSES, POPUP_ANIMATE_CLASSES]"
          class="z-100 max-h-60 w-(--reka-popover-trigger-width) overflow-y-auto p-1 outline-none"
          @open-auto-focus.prevent
        >
          <AiModelOptions
            :options="filtered"
            :total="options.length"
            :loading="isFetching"
            :selected-id="modelValue.trim()"
            @choose="choose"
          />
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
