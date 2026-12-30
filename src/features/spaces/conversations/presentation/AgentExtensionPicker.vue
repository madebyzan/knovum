<script setup lang="ts">
import { Blocks, Check, SlidersHorizontal } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import { useRouter } from "vue-router";

import { usePluginLabels } from "../../../../foundation/extensions/plugin-labels";
import type { AgentExtensionAvailability } from "../../../../shared/contracts/generated/extensions/AgentExtensionAvailability";
import type { AgentExtensionSelection } from "../../../../shared/contracts/generated/extensions/AgentExtensionSelection";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiScrollArea from "../../../../shared/ui/UiScrollArea.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";
import ConversationMcpSelection from "./ConversationMcpSelection.vue";

const selection = defineModel<AgentExtensionSelection>({ required: true });
const props = defineProps<{
  availability?: AgentExtensionAvailability | undefined;
  disabled: boolean;
  error?: string | undefined;
}>();

const router = useRouter();
const { describePlugin, describePluginSkill } = usePluginLabels();
const open = shallowRef(false);

const count = computed(
  () =>
    selection.value.pluginIds.length + selection.value.skillIds.length + selection.value.connections.length,
);
const hasUnavailableSelection = computed(
  () =>
    props.availability &&
    (selection.value.pluginIds.some(
      (id) => !props.availability?.plugins.some((plugin) => plugin.id === id),
    ) ||
      selection.value.skillIds.some((id) => !props.availability?.skills.some((skill) => skill.id === id)) ||
      selection.value.connections.some(
        (selected) =>
          !props.availability?.connections.some((connection) => connection.id === selected.connectionId),
      )),
);

function clearSelection() {
  selection.value = { pluginIds: [], skillIds: [], connections: [] };
}

function isSelected(kind: "pluginIds" | "skillIds", extensionId: string) {
  return selection.value[kind].includes(extensionId);
}

function toggleExtension(kind: "pluginIds" | "skillIds", extensionId: string) {
  const previous = selection.value[kind];
  selection.value = {
    ...selection.value,
    [kind]: previous.includes(extensionId)
      ? previous.filter((value) => value !== extensionId)
      : [...previous, extensionId],
  };
}

function openExtensionsSettings() {
  open.value = false;
  void router.push({ path: "/settings", query: { pane: "extensions" } });
}

const extensionGroups = computed(() =>
  [
    {
      kind: "pluginIds" as const,
      label: "plugins",
      extensions:
        props.availability?.plugins.map((plugin) => {
          const manifest = plugin.revision.manifest;
          const label = describePlugin(plugin.source, manifest.name, manifest.description);
          const capabilities = plugin.revision.components
            .filter((component) => component.supported && component.kind === "skill")
            .map(
              (component) =>
                describePluginSkill(plugin.source, manifest.name, component.name, component.description).name,
            );
          return {
            id: plugin.id,
            name: label.name,
            tooltip: label.description?.trim() || capabilities.join(" · "),
          };
        }) ?? [],
    },
    {
      kind: "skillIds" as const,
      label: "skills",
      extensions:
        props.availability?.skills.map((skill) => ({
          id: skill.id,
          name: skill.name,
          tooltip: skill.description?.trim() ?? "",
        })) ?? [],
    },
  ].filter((group) => group.extensions.length),
);

const isEmpty = computed(
  () =>
    Boolean(props.availability) &&
    !props.availability?.plugins.length &&
    !props.availability?.skills.length &&
    !props.availability?.connections.length,
);
</script>

<template>
  <UiPopover v-model:open="open" side="top" align="end" class="w-64 max-w-[calc(100vw-24px)] p-1.5">
    <template #trigger>
      <UiIconButton
        :label="$t('spaces.conversation.extensions.label')"
        size="sm"
        :active="open"
        :tooltip="!open"
        :disabled="disabled"
        :class="
          count
            ? 'flex h-(--knovum-control-height-sm) w-auto items-center gap-1 bg-surface-accent-subtle px-2 text-fg-accent hover:bg-surface-selected hover:text-fg-accent'
            : undefined
        "
        data-testid="conversation-extension-picker"
      >
        <Blocks class="size-3.5" :stroke-width="1.6" />
        <span v-if="count" class="text-caption tabular-nums">{{ count }}</span>
      </UiIconButton>
    </template>

    <UiScrollArea viewport-class="max-h-72">
      <section :aria-label="$t('spaces.conversation.extensions.label')">
        <p v-if="error" role="alert" class="px-2.5 py-1.5 text-caption text-fg-danger">
          {{ error }}
        </p>
        <div
          v-if="hasUnavailableSelection"
          role="alert"
          class="mb-1 flex items-center justify-between gap-2 rounded-md bg-surface-warning-subtle px-2.5 py-1.5 text-caption text-fg-warning"
        >
          <span class="min-w-0 flex-1">{{ $t("spaces.conversation.extensions.unavailable") }}</span>
          <UiButton
            size="sm"
            variant="ghost"
            class="h-6 shrink-0 px-1.5 text-caption-sm"
            :disabled="disabled"
            data-testid="clear-conversation-extensions"
            @click="clearSelection"
            >{{ $t("spaces.conversation.extensions.clearSelection") }}</UiButton
          >
        </div>

        <template v-for="(group, groupIndex) in extensionGroups" :key="group.kind">
          <UiSeparator v-if="groupIndex > 0" class="my-1.5" />
          <h3 class="px-2.5 pt-1.5 pb-1 text-caption-sm font-medium text-fg-tertiary">
            {{ $t(`extensions.overview.${group.label}`) }}
          </h3>
          <button
            v-for="extension in group.extensions"
            :key="extension.id"
            type="button"
            role="checkbox"
            :disabled="disabled"
            :aria-checked="isSelected(group.kind, extension.id)"
            :title="extension.tooltip || undefined"
            :data-testid="`conversation-${group.label}-${extension.id}`"
            class="flex min-h-interaction w-full cursor-default items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors duration-100 outline-none hover:bg-surface-control-hover focus-visible:bg-surface-control-hover disabled:opacity-40"
            @click="toggleExtension(group.kind, extension.id)"
          >
            <span class="min-w-0 flex-1 truncate text-label text-fg-primary">{{ extension.name }}</span>
            <Check
              v-if="isSelected(group.kind, extension.id)"
              class="size-3.5 shrink-0 text-fg-primary"
              :stroke-width="2"
            />
          </button>
        </template>

        <template v-if="availability?.connections.length">
          <UiSeparator v-if="extensionGroups.length" class="my-1.5" />
          <ConversationMcpSelection
            v-model="selection"
            :connections="availability.connections"
            :disabled="disabled"
          />
        </template>

        <p v-if="isEmpty" class="px-2.5 py-4 text-center text-caption text-fg-tertiary">
          {{ $t("spaces.conversation.extensions.empty") }}
        </p>

        <p
          v-for="diagnostic in availability?.diagnostics"
          :key="diagnostic"
          class="px-2.5 py-1 text-caption-sm text-fg-warning"
        >
          {{ diagnostic }}
        </p>
      </section>
    </UiScrollArea>

    <UiSeparator class="my-1.5" />
    <button
      type="button"
      class="flex min-h-interaction w-full cursor-default items-center gap-2.5 rounded-md px-2.5 text-label text-fg-secondary transition-colors duration-100 outline-none hover:bg-surface-control-hover hover:text-fg-primary focus-visible:bg-surface-control-hover"
      @click="openExtensionsSettings"
    >
      <SlidersHorizontal class="size-3.5 shrink-0" :stroke-width="1.6" />
      <span>{{ $t("spaces.conversation.extensions.manage") }}</span>
    </button>
  </UiPopover>
</template>
