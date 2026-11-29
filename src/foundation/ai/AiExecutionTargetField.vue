<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, onMounted, shallowRef, watch, type HTMLAttributes } from "vue";
import { useI18n } from "vue-i18n";

import type { ModelSpec } from "../../shared/contracts/generated/ModelSpec";
import type { ProviderDescriptor } from "../../shared/contracts/generated/ProviderDescriptor";
import type { RoutingPurpose } from "../../shared/contracts/generated/RoutingPurpose";
import type { TaskTarget } from "../../shared/contracts/generated/TaskTarget";
import UiButton from "../../shared/ui/UiButton.vue";
import UiSelect from "../../shared/ui/UiSelect.vue";
import { getErrorMessage } from "../errors/error-format";
import { availableExecutionTargets, defaultExecutionTarget } from "./ai-execution";
import { fetchModelSpec } from "./providers";
import { openAiSettings } from "./ai-settings-navigation";
import { useAiSettingsStore } from "./ai-settings-store";
import { useExecutionCatalogQuery } from "./use-execution-catalog-query";

const props = defineProps<{
  purpose: RoutingPurpose;
  disabled?: boolean | undefined;
  compact?: boolean | undefined;
  hideWhenSingle?: boolean | undefined;
  class?: HTMLAttributes["class"];
}>();
const target = defineModel<TaskTarget | undefined>();
const { t } = useI18n();
const store = useAiSettingsStore();
const catalog = useExecutionCatalogQuery({ detectInstallations: false });
const { settings, ready, loadError } = storeToRefs(store);
const baseOptions = computed(() =>
  availableExecutionTargets(settings.value, props.purpose).map((option) =>
    Object.assign({}, option, {
      label:
        option.target.type === "agent"
          ? (catalog.data.value?.agents.find(
              ({ kind }) => option.target.type === "agent" && kind === option.target.runtimeKind,
            )?.displayName ?? option.label)
          : option.label,
      description: t(option.target.type === "model" ? "ai.target.modelApi" : "ai.target.desktopAgent"),
    }),
  ),
);

const isMediaPurpose = computed(
  () => props.purpose === "image-generation" || props.purpose === "video-generation",
);
const mediaCandidates = computed(() =>
  baseOptions.value.flatMap((option) => {
    if (option.target.type !== "model") return [];
    const connection = settings.value.connections.find(
      ({ id }) => id === option.target.connectionId,
    );
    const model = connection?.models.find(({ id }) => id === option.target.modelId);
    return connection && model
      ? [{ targetKey: option.value, provider: connection.provider, model: model.model }]
      : [];
  }),
);
const mediaSignature = computed(() =>
  JSON.stringify([props.purpose, mediaCandidates.value]),
);
const compatibleMediaTargets = shallowRef<ReadonlySet<string>>(new Set());
const loadedMediaSignature = shallowRef<string>();
const mediaSpecsLoading = computed(
  () => isMediaPurpose.value && loadedMediaSignature.value !== mediaSignature.value,
);

const modelSpecRequests = new Map<string, Promise<ModelSpec>>();
function requestModelSpec(provider: ProviderDescriptor["id"], model: string) {
  const key = JSON.stringify([provider, model]);
  let request = modelSpecRequests.get(key);
  if (!request) {
    request = fetchModelSpec(provider, model);
    modelSpecRequests.set(key, request);
    void request.catch(() => modelSpecRequests.delete(key));
  }
  return request;
}

watch(
  mediaSignature,
  async (signature, _previous, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    if (!isMediaPurpose.value) {
      compatibleMediaTargets.value = new Set();
      loadedMediaSignature.value = signature;
      return;
    }
    const purpose = props.purpose;
    const candidates = [...mediaCandidates.value];
    const specs = await Promise.all(
      candidates.map(async (candidate) => {
        try {
          return await requestModelSpec(candidate.provider, candidate.model);
        } catch {
          return null;
        }
      }),
    );
    if (!active) return;
    const compatible = new Set<string>();
    candidates.forEach((candidate, index) => {
      const spec = specs[index];
      const modes =
        purpose === "image-generation" ? spec?.image?.inputModes : spec?.video?.inputModes;
      if (modes && modes.length > 0) compatible.add(candidate.targetKey);
    });
    compatibleMediaTargets.value = compatible;
    loadedMediaSignature.value = signature;
  },
  { immediate: true },
);

const options = computed(() =>
  baseOptions.value.filter((option) => {
    if (!isMediaPurpose.value || option.target.type === "agent") return true;
    return (
      loadedMediaSignature.value === mediaSignature.value &&
      compatibleMediaTargets.value.has(option.value)
    );
  }),
);
const value = computed(() => (target.value ? JSON.stringify(target.value) : ""));
const showSelect = computed(
  () => !props.hideWhenSingle || !ready.value || Boolean(loadError.value) || options.value.length !== 1,
);
const showField = computed(
  () =>
    Boolean(loadError.value) ||
    showSelect.value ||
    (!props.compact && ready.value && options.value.length === 0),
);

function isSelectableExecutionTarget(encodedTarget: string): boolean {
  return options.value.some((option) => option.value === encodedTarget);
}

function selectTarget(selectedValue: string) {
  const selected = options.value.find((option) => option.value === selectedValue);
  if (!selected) throw new Error("AI execution target is unavailable");
  target.value = { ...selected.target };
}

function currentTargetIsSelectable(): boolean {
  return target.value !== undefined && isSelectableExecutionTarget(JSON.stringify(target.value));
}

function resolveConfiguredTarget(): TaskTarget | undefined {
  const configured = defaultExecutionTarget(settings.value, props.purpose) ?? undefined;
  if (!configured) return;
  return isSelectableExecutionTarget(JSON.stringify(configured)) ? configured : undefined;
}

function synchronizeTarget() {
  if (!ready.value || mediaSpecsLoading.value || currentTargetIsSelectable()) return;
  target.value = resolveConfiguredTarget();
}

async function load() {
  await store.ensureLoaded();
}

watch([ready, options, mediaSpecsLoading, () => props.purpose], synchronizeTarget, { immediate: true });

onMounted(load);
</script>

<template>
  <div v-if="showField" :class="[props.class, compact && 'flex min-w-0 items-center gap-1']">
    <div
      v-if="loadError"
      :class="
        compact
          ? 'flex items-center gap-2 text-caption text-fg-danger'
          : 'space-y-2 rounded-md border border-stroke-danger/30 bg-surface-danger-subtle p-3'
      "
    >
      <p :class="compact ? 'truncate' : 'text-label font-medium'">
        {{ t("ai.configuration.unavailable") }}
      </p>
      <p v-if="!compact" class="text-caption wrap-break-word text-fg-secondary">
        {{ getErrorMessage(loadError) }}
      </p>
      <UiButton size="sm" variant="secondary" @click="load">{{ t("common.retry") }}</UiButton>
    </div>
    <template v-else-if="compact">
      <UiSelect
        v-if="showSelect"
        :model-value="value"
        :label="t('ai.target.label')"
        :options="options"
        :disabled="disabled || !ready || mediaSpecsLoading || Boolean(loadError) || options.length === 0"
        :placeholder="t('ai.target.none')"
        size="sm"
        class="min-w-0 flex-1 border-transparent bg-transparent shadow-none hover:bg-surface-control-hover"
        @update:model-value="selectTarget"
      />
    </template>
    <div
      v-else-if="ready && options.length === 0"
      class="space-y-2 rounded-md border border-stroke-default/70 bg-surface-panel/60 p-3"
    >
      <div class="space-y-0.5">
        <p class="text-label font-medium text-fg-primary">{{ t("ai.unavailable.title") }}</p>
        <p class="text-caption leading-relaxed text-fg-secondary">
          {{ t("ai.unavailable.description") }}
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <UiButton size="sm" variant="secondary" @click="openAiSettings('aiProviders')">
          {{ t("ai.configuration.open") }}
        </UiButton>
      </div>
    </div>
    <label v-else-if="showSelect" class="block space-y-1.5 text-label font-medium">
      {{ t("ai.target.label") }}
      <UiSelect
        :model-value="value"
        :label="t('ai.target.label')"
        :options="options"
        :disabled="disabled || !ready || mediaSpecsLoading || Boolean(loadError) || options.length === 0"
        :placeholder="t('ai.target.none')"
        @update:model-value="selectTarget"
      />
    </label>
  </div>
</template>
