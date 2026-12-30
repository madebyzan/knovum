<script setup lang="ts">
import { Check, ChevronDown, Cpu, Globe, Layers, Monitor, SlidersHorizontal } from "@lucide/vue";
import {
  DropdownMenuGroup,
  DropdownMenuItemIndicator,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "reka-ui";
import { useI18n } from "vue-i18n";

import { openAiSettings } from "../../../../foundation/ai/ai-settings-navigation";
import { formatTargetKey } from "../../../../foundation/ai/target-key";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiDropdownMenuItem from "../../../../shared/ui/UiDropdownMenuItem.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";
import { useConversationTargetOptions } from "./use-conversation-target-options";

const props = defineProps<{
  spaceId?: string | undefined;
  sessionId?: string | undefined;
}>();
const target = defineModel<TaskTarget | undefined>();
const available = defineModel<boolean>("available", { default: false });
const { t } = useI18n();

const {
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
} = useConversationTargetOptions({
  spaceId: () => props.spaceId,
  sessionId: () => props.sessionId,
  target,
  available,
});
</script>

<template>
  <div class="min-w-0 flex-1">
    <p v-if="settings.loadError" class="text-caption text-fg-danger" role="alert">
      {{ t("ai.configuration.unavailable") }}: {{ getErrorMessage(settings.loadError) }}
    </p>
    <UiDropdownMenu
      v-model:open="menuOpen"
      side="top"
      align="start"
      class="max-h-96 w-72 max-w-[calc(100vw-24px)] overflow-y-auto p-1.5"
    >
      <template #trigger>
        <UiButton
          variant="ghost"
          size="sm"
          class="max-w-full min-w-0 justify-start gap-1.5 rounded-lg bg-surface-control/55 px-2 text-caption font-medium text-fg-secondary hover:bg-surface-control hover:text-fg-primary"
          :disabled="!settings.ready"
        >
          <Monitor
            v-if="target?.type === 'agent'"
            class="size-3.5 shrink-0 text-fg-tertiary"
            :stroke-width="1.6"
          />
          <Cpu v-else class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
          <span class="min-w-0 truncate">{{ selectedLabel }}</span>
          <UiBadge v-if="scopeBadgeKey" size="sm" variant="neutral" class="shrink-0">
            {{ t(scopeBadgeKey) }}
          </UiBadge>
          <ChevronDown class="size-3 shrink-0 text-fg-tertiary" />
        </UiButton>
      </template>
      <DropdownMenuRadioGroup :model-value="selectedKey">
        <DropdownMenuGroup v-if="knovumCloudModels.length">
          <DropdownMenuLabel class="px-2.5 pt-1.5 pb-1 text-caption-sm font-medium text-fg-tertiary">
            {{ t("ai.target.groups.knovumCloud") }}
          </DropdownMenuLabel>
          <DropdownMenuRadioItem
            v-for="model in knovumCloudModels"
            :key="model.value"
            :value="model.value"
            :text-value="model.label"
            class="relative flex min-h-interaction cursor-default items-center gap-2 rounded-md px-2.5 py-1.5 pr-8 outline-none data-highlighted:bg-surface-control-hover"
            @select="select(model.target)"
          >
            <span class="min-w-0 flex-1 truncate text-label text-fg-primary">{{ model.name }}</span>
            <span
              v-if="knovumCloudRates.get(model.modelIdentifier)"
              class="shrink-0 font-mono text-caption-sm text-fg-tertiary tabular-nums"
              :title="formatRateTooltip(model.modelIdentifier)"
            >
              {{ knovumCloudRates.get(model.modelIdentifier)?.compactLabel }}
            </span>
            <DropdownMenuItemIndicator class="absolute right-2.5 text-fg-accent">
              <Check class="size-4" />
            </DropdownMenuItemIndicator>
          </DropdownMenuRadioItem>
        </DropdownMenuGroup>
        <UiSeparator v-if="knovumCloudModels.length && customModels.length" class="my-1.5" />
        <DropdownMenuGroup v-if="customModels.length || !knovumCloudModels.length">
          <DropdownMenuLabel class="px-2.5 pt-1.5 pb-1 text-caption-sm font-medium text-fg-tertiary">
            {{
              t(
                customModels.length
                  ? "ai.target.groups.customModels"
                  : "spaces.conversation.agents.builtinAgent",
              )
            }}
          </DropdownMenuLabel>
          <DropdownMenuRadioItem
            v-for="model in customModels"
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
        <template v-if="desktopAgents.length || catalog.error.value">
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
        </template>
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
        <SlidersHorizontal class="size-4" />{{ t("spaces.conversation.agents.manage") }}
      </UiDropdownMenuItem>
    </UiDropdownMenu>
  </div>
</template>
