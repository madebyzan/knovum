import { computed, onMounted, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import {
  availableModelTargets,
  defaultExecutionTarget,
  resolveExecutionTarget,
} from "../../../../foundation/ai/ai-execution";
import { useAiSettingsStore } from "../../../../foundation/ai/ai-settings-store";
import { mutateAiSettings } from "../../../../foundation/ai/settings-mutations";
import { formatTargetKey } from "../../../../foundation/ai/target-key";
import { useExecutionCatalogQuery } from "../../../../foundation/ai/use-execution-catalog-query";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import { toast } from "../../../../shared/ui/toast";
import { useKnovumCloudTextRates } from "./use-knovum-cloud-text-rates";

export function useConversationTargetOptions(options: {
  readonly target: { value: TaskTarget | undefined };
  readonly available: { value: boolean };
}) {
  const { t, locale } = useI18n();
  const settings = useAiSettingsStore();
  const catalog = useExecutionCatalogQuery({ detectInstallations: false });
  const menuOpen = shallowRef(false);
  const hasOpenedMenu = shallowRef(false);
  watch(menuOpen, (isOpen) => {
    if (isOpen) hasOpenedMenu.value = true;
  });

  const models = computed(() => availableModelTargets(settings.settings, "agent"));
  const modelChoices = computed(() =>
    models.value.map((choice) => {
      const selected = choice.target;
      const connection = settings.settings.connections.find(({ id }) => id === selected.connectionId);
      const model = connection?.models.find(({ id }) => id === selected.modelId);
      return {
        ...choice,
        name: model?.name ?? choice.label,
        modelIdentifier: model?.model ?? "",
        connectionName: connection?.name,
      };
    }),
  );
  const knovumCloudModels = computed(() =>
    modelChoices.value.filter((choice) => choice.tier === "knovum_cloud"),
  );
  const customModels = computed(() => modelChoices.value.filter((choice) => choice.tier === "custom_model"));
  const knovumCloudRates = useKnovumCloudTextRates(
    () => knovumCloudModels.value.map((choice) => choice.modelIdentifier),
    hasOpenedMenu,
  );
  const desktopAgents = computed(() =>
    (catalog.data.value?.agents ?? []).filter((agent) =>
      settings.settings.desktopAgents.some(
        (configured) => configured.kind === agent.kind && configured.enabled,
      ),
    ),
  );

  const effectiveTarget = computed<TaskTarget | undefined>(() => {
    const configured = defaultExecutionTarget(settings.settings, "agent");
    return configured && resolveExecutionTarget(settings.settings, "agent", configured)
      ? configured
      : undefined;
  });
  const selectedKey = computed(() => (options.target.value ? formatTargetKey(options.target.value) : ""));
  const selectedLabel = computed(() => {
    const model = models.value.find(({ value }) => value === selectedKey.value);
    if (model) return model.label;
    const agent = desktopAgents.value.find(
      ({ kind }) => formatTargetKey({ type: "agent", runtimeKind: kind }) === selectedKey.value,
    );
    return agent ? agent.displayName : t("spaces.conversation.agents.select");
  });

  function formatRateTooltip(modelIdentifier: string) {
    const rate = knovumCloudRates.value.get(modelIdentifier);
    if (!rate) return undefined;
    return t("ai.pricing.textRateTooltip", {
      input: rate.inputPer1M.toLocaleString(locale.value),
      output: rate.outputPer1M.toLocaleString(locale.value),
    });
  }

  watch(
    [selectedKey, models, desktopAgents, () => settings.ready],
    () => {
      options.available.value = Boolean(
        options.target.value &&
        settings.ready &&
        (models.value.some(({ value }) => value === selectedKey.value) ||
          desktopAgents.value.some(
            ({ kind }) => formatTargetKey({ type: "agent", runtimeKind: kind }) === selectedKey.value,
          )),
      );
    },
    { immediate: true },
  );

  watch(
    effectiveTarget,
    (next) => {
      options.target.value = next ? { ...next } : undefined;
    },
    { immediate: true },
  );

  async function select(selected: TaskTarget) {
    const previous = options.target.value ? { ...options.target.value } : undefined;
    const next = { ...selected };
    options.target.value = next;
    try {
      await mutateAiSettings(() =>
        settings.commit((draft) => {
          draft.defaults.agent = next;
        }),
      );
    } catch (error) {
      options.target.value = previous;
      toast.error(getErrorMessage(error));
    }
  }

  onMounted(() => void settings.ensureLoaded());

  return {
    settings,
    catalog,
    menuOpen,
    models,
    knovumCloudModels,
    customModels,
    knovumCloudRates,
    desktopAgents,
    selectedKey,
    selectedLabel,
    formatRateTooltip,
    select,
  };
}
