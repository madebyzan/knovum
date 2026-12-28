<script setup lang="ts">
import { Check, ChevronDown, Globe, Layers, Monitor, Settings2 } from "@lucide/vue";
import {
  DropdownMenuGroup,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "reka-ui";
import { computed, onMounted, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { availableModelTargets } from "../../../../foundation/ai/ai-execution";
import { useAiScopeStore } from "../../../../foundation/ai/ai-scope-store";
import { openAiSettings } from "../../../../foundation/ai/ai-settings-navigation";
import { useAiSettingsStore } from "../../../../foundation/ai/ai-settings-store";
import { isLoopbackEndpoint } from "../../../../foundation/ai/schema/models";
import { mutateAiSettings } from "../../../../foundation/ai/settings-mutations";
import { formatTargetKey } from "../../../../foundation/ai/target-key";
import { useExecutionCatalogQuery } from "../../../../foundation/ai/use-execution-catalog-query";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import AutonomousAgentIcon from "../../../../shared/ui/icons/AutonomousAgentIcon.vue";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiDropdownMenuItem from "../../../../shared/ui/UiDropdownMenuItem.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";

const props = defineProps<{
  spaceId?: string | undefined;
  sessionId?: string | undefined;
}>();
const target = defineModel<TaskTarget | undefined>();
const available = defineModel<boolean>("available", { default: false });
const { t } = useI18n();
const settings = useAiSettingsStore();
const scopeStore = useAiScopeStore();
const catalog = useExecutionCatalogQuery({ detectInstallations: false });

/** Built-in Knovum Agent models: enabled connections + models carrying text-generation + tool-calling. */
const isLocalOnly = computed(() => scopeStore.getSpacePrivacyTier(props.spaceId) === "local_only");
const models = computed(() =>
  availableModelTargets(settings.settings, "agent").filter(({ target: item }) => {
    if (!isLocalOnly.value) return true;
    const conn = settings.settings.connections.find(({ id }) => id === item.connectionId);
    return Boolean(conn && isLoopbackEndpoint(conn.baseUrl));
  }),
);
const modelChoices = computed(() =>
  models.value.map((option) => {
    const selected = option.target;
    const connection = settings.settings.connections.find(({ id }) => id === selected.connectionId);
    return {
      ...option,
      name: connection?.models.find(({ id }) => id === selected.modelId)?.name,
      connectionName: connection?.name,
    };
  }),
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
    spaceId: props.spaceId,
    sessionId: props.sessionId,
  }),
);

const selectedKey = computed(() => (target.value ? formatTargetKey(target.value) : ""));
const selectedLabel = computed(() => {
  const model = models.value.find(({ value }) => value === selectedKey.value);
  if (model) return model.label;
  const agent = desktopAgents.value.find(
    ({ kind }) => formatTargetKey({ type: "agent", runtimeKind: kind }) === selectedKey.value,
  );
  if (agent) return agent.displayName;
  return t("spaces.conversation.agents.select");
});

const scopeBadgeKey = computed(() => {
  if (effective.value.origin === "session") return "spaces.conversation.agents.scopeSession";
  if (effective.value.origin === "space") return "spaces.conversation.agents.scopeSpace";
  return undefined;
});

watch(
  [selectedKey, models, desktopAgents, () => settings.ready],
  () => {
    available.value = Boolean(
      target.value &&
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
  [() => effective.value.target, () => props.sessionId, () => props.spaceId],
  () => {
    target.value = effective.value.target ? { ...effective.value.target } : undefined;
  },
  { immediate: true },
);

/** Selecting in-conversation updates ONLY the current session override (never global defaults). */
function select(selected: TaskTarget) {
  target.value = { ...selected };
  if (props.sessionId) {
    scopeStore.setSessionOverride(props.sessionId, "agent", selected);
  }
}

async function promoteToSpace() {
  const spaceId = props.spaceId;
  const sessionId = props.sessionId;
  if (!spaceId || !target.value) return;
  const promoted = { ...target.value };
  try {
    await scopeStore.setSpacePolicy(spaceId, "agent", promoted);
    if (sessionId) scopeStore.setSessionOverride(sessionId, "agent", undefined);
    toast.success(t("spaces.conversation.agents.promotedToSpace"));
  } catch (error) {
    toast.error(getErrorMessage(error));
  }
}

async function promoteToGlobal() {
  if (!target.value) return;
  const spaceId = props.spaceId;
  const sessionId = props.sessionId;
  const promoted = { ...target.value };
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
  () => props.spaceId,
  (spaceId) => {
    void scopeStore.ensureSpacePolicyLoaded(spaceId).catch(() => undefined);
  },
  { immediate: true },
);

onMounted(() => void settings.ensureLoaded());
</script>

<template>
  <div class="min-w-0 flex-1">
    <p v-if="settings.loadError" class="text-caption text-fg-danger" role="alert">
      {{ t("ai.configuration.unavailable") }}: {{ getErrorMessage(settings.loadError) }}
    </p>
    <UiDropdownMenu
      side="top"
      align="start"
      class="max-h-96 w-64 max-w-[calc(100vw-24px)] overflow-y-auto p-1.5"
    >
      <template #trigger>
        <UiButton
          variant="ghost"
          size="sm"
          class="max-w-full min-w-0 justify-start gap-1.5 rounded-lg bg-surface-control/55 px-2 text-caption font-medium text-fg-secondary hover:bg-surface-control hover:text-fg-primary"
          :disabled="!settings.ready"
        >
          <Monitor v-if="target?.type === 'agent'" class="size-3.5 shrink-0 text-fg-tertiary" />
          <AutonomousAgentIcon v-else class="size-3.5 shrink-0 text-fg-tertiary" />
          <span class="min-w-0 truncate">{{ selectedLabel }}</span>
          <UiBadge v-if="scopeBadgeKey" size="sm" variant="neutral" class="shrink-0">
            {{ t(scopeBadgeKey) }}
          </UiBadge>
          <ChevronDown class="size-3 shrink-0 text-fg-tertiary" />
        </UiButton>
      </template>
      <DropdownMenuRadioGroup :model-value="selectedKey">
        <DropdownMenuGroup>
          <DropdownMenuLabel class="px-2.5 pt-1.5 pb-1 text-caption-sm font-medium text-fg-tertiary">
            {{ t("spaces.conversation.agents.builtinAgent") }}
          </DropdownMenuLabel>
          <DropdownMenuRadioItem
            v-for="model in modelChoices"
            :key="model.value"
            :value="model.value"
            :text-value="model.label"
            class="relative flex min-h-12 cursor-default items-center rounded-md px-2.5 py-1.5 pr-8 outline-none data-highlighted:bg-surface-control-hover"
            @select="select(model.target)"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate text-label text-fg-primary">{{ model.name }}</span>
              <span class="block truncate text-caption-sm text-fg-tertiary">{{ model.connectionName }}</span>
            </span>
            <DropdownMenuItemIndicator class="absolute right-2.5 text-fg-accent">
              <Check class="size-4" />
            </DropdownMenuItemIndicator>
          </DropdownMenuRadioItem>
          <p v-if="!models.length" class="px-2.5 py-2 text-caption text-fg-tertiary">
            {{ t("spaces.conversation.agents.noModel") }}
          </p>
        </DropdownMenuGroup>
        <UiSeparator class="my-1.5" />
        <DropdownMenuGroup>
          <DropdownMenuLabel class="px-2.5 pt-1.5 pb-1 text-caption-sm font-medium text-fg-tertiary">
            {{ t("spaces.conversation.agents.desktop") }}
          </DropdownMenuLabel>
          <DropdownMenuRadioItem
            v-for="agent in desktopAgents"
            :key="agent.kind"
            :value="formatTargetKey({ type: 'agent', runtimeKind: agent.kind })"
            :text-value="agent.displayName"
            class="relative flex min-h-interaction cursor-default items-center rounded-md px-2.5 py-1.5 pr-8 outline-none data-highlighted:bg-surface-control-hover"
            @select="select({ type: 'agent', runtimeKind: agent.kind })"
          >
            <span class="min-w-0 flex-1 truncate text-label text-fg-primary">{{ agent.displayName }}</span>
            <DropdownMenuItemIndicator class="absolute right-2.5 text-fg-accent">
              <Check class="size-4" />
            </DropdownMenuItemIndicator>
          </DropdownMenuRadioItem>
          <p v-if="catalog.error.value" class="px-2.5 py-2 text-caption text-fg-danger" role="alert">
            {{ getErrorMessage(catalog.error.value) }}
          </p>
        </DropdownMenuGroup>
      </DropdownMenuRadioGroup>
      <template v-if="target && available">
        <UiSeparator class="my-1.5" />
        <UiDropdownMenuItem v-if="spaceId" class="gap-2.5 px-2.5 text-fg-secondary" @select="promoteToSpace">
          <Layers class="size-4" />{{ t("spaces.conversation.agents.promoteSpace") }}
        </UiDropdownMenuItem>
        <UiDropdownMenuItem class="gap-2.5 px-2.5 text-fg-secondary" @select="promoteToGlobal">
          <Globe class="size-4" />{{ t("spaces.conversation.agents.promoteGlobal") }}
        </UiDropdownMenuItem>
      </template>
      <UiSeparator class="my-1.5" />
      <UiDropdownMenuItem class="gap-2.5 px-2.5 text-fg-secondary" @select="openAiSettings('aiRouting')">
        <Settings2 class="size-4" />{{ t("spaces.conversation.agents.manage") }}
      </UiDropdownMenuItem>
    </UiDropdownMenu>
  </div>
</template>
