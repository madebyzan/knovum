import { computed, onMounted, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { availableModelTargets } from "../../../../foundation/ai/ai-execution";
import { useAiScopeStore } from "../../../../foundation/ai/ai-scope-store";
import { useAiSettingsStore } from "../../../../foundation/ai/ai-settings-store";
import { isLoopbackEndpoint } from "../../../../foundation/ai/schema/models";
import { mutateAiSettings } from "../../../../foundation/ai/settings-mutations";
import { formatTargetKey } from "../../../../foundation/ai/target-key";
import { useExecutionCatalogQuery } from "../../../../foundation/ai/use-execution-catalog-query";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import { useKnovumCloudTextRates } from "./use-knovum-cloud-text-rates";

export function useConversationTargetOptions(options: {
  readonly spaceId: () => string | undefined;
  readonly sessionId: () => string | undefined;
  readonly target: { value: TaskTarget | undefined };
  readonly available: { value: boolean };
}) {
  const { t, locale } = useI18n();
  const settings = useAiSettingsStore();
  const scopeStore = useAiScopeStore();
  const catalog = useExecutionCatalogQuery({ detectInstallations: false });
  const menuOpen = shallowRef(false);
  const hasOpenedMenu = shallowRef(false);
  watch(menuOpen, (isOpen) => {
    if (isOpen) hasOpenedMenu.value = true;
  });

  const isLocalOnly = computed(() => scopeStore.getSpacePrivacyTier(options.spaceId()) === "local_only");
  const models = computed(() =>
    availableModelTargets(settings.settings, "agent").filter(({ target: item }) => {
      if (!isLocalOnly.value) return true;
      const conn = settings.settings.connections.find(({ id }) => id === item.connectionId);
      return Boolean(conn && isLoopbackEndpoint(conn.baseUrl));
    }),
  );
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
    isLocalOnly.value
      ? []
      : (catalog.data.value?.agents ?? []).filter((agent) =>
          settings.settings.desktopAgents.some(
            (configured) => configured.kind === agent.kind && configured.enabled,
          ),
        ),
  );

  const effective = computed(() =>
    scopeStore.resolveEffectiveTarget("agent", {
      spaceId: options.spaceId(),
      sessionId: options.sessionId(),
    }),
  );
  const selectedKey = computed(() => (options.target.value ? formatTargetKey(options.target.value) : ""));
  const selectedLabel = computed(() => {
    const model = models.value.find(({ value }) => value === selectedKey.value);
    if (model) return model.label;
    const agent = desktopAgents.value.find(
      ({ kind }) => formatTargetKey({ type: "agent", runtimeKind: kind }) === selectedKey.value,
    );
    return agent ? agent.displayName : t("spaces.conversation.agents.select");
  });
  const scopeBadgeKey = computed(() => {
    if (effective.value.origin === "session") return "spaces.conversation.agents.scopeSession";
    if (effective.value.origin === "space") return "spaces.conversation.agents.scopeSpace";
    return undefined;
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
    [() => effective.value.target, options.sessionId, options.spaceId],
    () => {
      options.target.value = effective.value.target ? { ...effective.value.target } : undefined;
    },
    { immediate: true },
  );

  function select(selected: TaskTarget) {
    options.target.value = { ...selected };
    const sessionId = options.sessionId();
    if (sessionId) scopeStore.setSessionOverride(sessionId, "agent", selected);
  }

  async function promoteToSpace() {
    const spaceId = options.spaceId();
    const sessionId = options.sessionId();
    if (!spaceId || !options.target.value) return;
    const promoted = { ...options.target.value };
    try {
      await scopeStore.setSpacePolicy(spaceId, "agent", promoted);
      if (sessionId) scopeStore.setSessionOverride(sessionId, "agent", undefined);
      toast.success(t("spaces.conversation.agents.promotedToSpace"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function promoteToGlobal() {
    if (!options.target.value) return;
    const spaceId = options.spaceId();
    const sessionId = options.sessionId();
    const promoted = { ...options.target.value };
    try {
      await mutateAiSettings(() =>
        settings.commit((draft) => {
          draft.defaults.agent = promoted;
        }),
      );
      if (sessionId) scopeStore.setSessionOverride(sessionId, "agent", undefined);
      if (spaceId && scopeStore.getSpacePolicy(spaceId, "agent")) {
        await scopeStore.setSpacePolicy(spaceId, "agent", undefined);
      }
      toast.success(t("spaces.conversation.agents.promotedToGlobal"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  watch(
    options.spaceId,
    (spaceId) => {
      void scopeStore.ensureSpacePolicyLoaded(spaceId).catch(() => undefined);
    },
    { immediate: true },
  );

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
    scopeBadgeKey,
    formatRateTooltip,
    select,
    promoteToSpace,
    promoteToGlobal,
  };
}
