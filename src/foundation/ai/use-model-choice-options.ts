import { storeToRefs } from "pinia";
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";

import type { LocalModelCapability } from "../../shared/contracts/generated/ai/LocalModelCapability";
import type { LocalModelId } from "../../shared/contracts/generated/ai/LocalModelId";
import type { RoutingPurpose } from "../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskTarget } from "../../shared/contracts/generated/ai/TaskTarget";
import { useLocalModelsQuery } from "../runtime/use-local-models-query";
import { availableExecutionTargets, defaultExecutionTarget } from "./ai-execution";
import { useAiSettingsStore } from "./ai-settings-store";
import {
  EXECUTION_TARGET_TIER_DESCRIPTION_KEYS,
  resolveExecutionTargetLabel,
} from "./execution-target-presentation";
import { localModelChoiceOptions } from "./local-model-choice";
import { decideModelChoice, preferredChoiceId, type ModelChoiceOption } from "./model-choice";
import { formatTargetKey, parseTargetKey } from "./target-key";
import { useExecutionCatalogQuery } from "./use-execution-catalog-query";

export function useLocalModelOptions(
  capability: () => LocalModelCapability,
  enabled: () => boolean = () => true,
) {
  const catalog = useLocalModelsQuery(enabled);
  const decision = computed(() =>
    decideModelChoice(localModelChoiceOptions(catalog.data.value ?? [], capability())),
  );
  const options = computed<readonly ModelChoiceOption[]>(() =>
    decision.value.kind === "choose" ? decision.value.options : [],
  );
  const defaultId = computed<LocalModelId | undefined>(() => {
    const current = decision.value;
    if (current.kind === "run") return current.id as LocalModelId;
    if (current.kind === "choose") return current.selectedId as LocalModelId;
    return undefined;
  });
  return { options, defaultId };
}

export function useRoutedTargetOptions(purpose: () => RoutingPurpose) {
  const { t } = useI18n();
  const store = useAiSettingsStore();
  const catalog = useExecutionCatalogQuery({ detectInstallations: false });
  const { settings, ready } = storeToRefs(store);
  onMounted(() => void store.ensureLoaded());

  const allOptions = computed<ModelChoiceOption[]>(() => {
    if (!ready.value) return [];
    const currentPurpose = purpose();
    const configured = defaultExecutionTarget(settings.value, currentPurpose);
    const configuredKey = configured ? formatTargetKey(configured) : undefined;
    return availableExecutionTargets(settings.value, currentPurpose).map((option) => ({
      id: option.value,
      name: resolveExecutionTargetLabel(option, catalog.data.value?.agents),
      description: t(EXECUTION_TARGET_TIER_DESCRIPTION_KEYS[option.tier]),
      runnable: true,
      preferred: option.value === configuredKey,
    }));
  });

  const options = computed<readonly ModelChoiceOption[]>(() =>
    allOptions.value.length > 1 ? allOptions.value : [],
  );
  const defaultTarget = computed<TaskTarget | undefined>(() => {
    const id = preferredChoiceId(allOptions.value);
    return id ? parseTargetKey(id) : undefined;
  });
  function targetForId(id: string): TaskTarget | undefined {
    return allOptions.value.some((option) => option.id === id) ? parseTargetKey(id) : undefined;
  }

  return { options, defaultTarget, targetForId };
}
