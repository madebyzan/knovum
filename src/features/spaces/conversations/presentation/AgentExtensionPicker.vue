<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";

import { usePluginLabels } from "../../../../foundation/extensions/plugin-labels";
import type { AgentExtensionAvailability } from "../../../../shared/contracts/generated/extensions/AgentExtensionAvailability";
import type { AgentExtensionSelection } from "../../../../shared/contracts/generated/extensions/AgentExtensionSelection";
import ModularExtensionIcon from "../../../../shared/ui/icons/ModularExtensionIcon.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiCheckbox from "../../../../shared/ui/UiCheckbox.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiScrollArea from "../../../../shared/ui/UiScrollArea.vue";
import ConversationMcpSelection from "./ConversationMcpSelection.vue";
const selection = defineModel<AgentExtensionSelection>({ required: true });
const props = defineProps<{
  availability?: AgentExtensionAvailability | undefined;
  disabled: boolean;
  error?: string | undefined;
}>();
const router = useRouter();
const { describePlugin, describePluginSkill } = usePluginLabels();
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
function toggleExtension(kind: "pluginIds" | "skillIds", extensionId: string) {
  const previous = selection.value[kind];
  selection.value = {
    ...selection.value,
    [kind]: previous.includes(extensionId)
      ? previous.filter((value) => value !== extensionId)
      : [...previous, extensionId],
  };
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
            description: label.description,
            capabilities,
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
          description: skill.description,
          capabilities: [] as string[],
        })) ?? [],
    },
  ].filter((group) => group.extensions.length),
);
</script>

<template>
  <UiPopover side="top" align="end" class="w-80 max-w-[calc(100vw-24px)] p-0">
    <template #trigger>
      <UiIconButton
        :label="$t('spaces.conversation.extensions.label')"
        :title="$t('spaces.conversation.extensions.label')"
        size="sm"
        :disabled="disabled"
        :class="count ? 'flex h-(--knovum-control-height-sm) w-auto items-center gap-1 px-2' : undefined"
        data-testid="conversation-extension-picker"
      >
        <ModularExtensionIcon class="size-3.5" :stroke-width="1.6" />
        <span v-if="count" class="text-caption tabular-nums">{{ count }}</span>
      </UiIconButton>
    </template>
    <header class="px-3 py-2.5 text-label font-medium text-fg-primary">
      {{ $t("spaces.conversation.extensions.label") }}
    </header>
    <UiScrollArea viewport-class="max-h-72">
      <section class="space-y-3 px-3 pb-3" :aria-label="$t('spaces.conversation.extensions.label')">
        <p v-if="error" role="alert" class="text-caption text-fg-danger">{{ error }}</p>
        <p v-if="hasUnavailableSelection" role="alert" class="text-caption text-fg-warning">
          {{ $t("spaces.conversation.extensions.unavailable") }}
          <UiButton
            size="sm"
            variant="ghost"
            :disabled="disabled"
            data-testid="clear-conversation-extensions"
            @click="selection = { pluginIds: [], skillIds: [], connections: [] }"
            >{{ $t("spaces.conversation.extensions.clearSelection") }}</UiButton
          >
        </p>

        <section v-for="group in extensionGroups" :key="group.kind" class="space-y-1">
          <h3 class="pb-1 text-caption font-medium text-fg-tertiary">
            {{ $t(`extensions.overview.${group.label}`) }}
          </h3>
          <label
            v-for="extension in group.extensions"
            :key="extension.id"
            class="flex cursor-default items-start gap-2.5 rounded-md p-2 hover:bg-surface-control-hover"
          >
            <UiCheckbox
              class="mt-0.5"
              :disabled="disabled"
              :model-value="selection[group.kind].includes(extension.id)"
              :label="extension.name"
              :data-testid="`conversation-${group.label}-${extension.id}`"
              @update:model-value="toggleExtension(group.kind, extension.id)"
            />
            <span class="min-w-0 flex-1">
              <span class="block text-label font-medium break-words text-fg-primary">{{
                extension.name
              }}</span>
              <span
                class="mt-0.5 line-clamp-2 text-caption break-words text-fg-secondary"
                :title="extension.description ?? undefined"
                >{{ extension.description }}</span
              >
              <span
                v-if="extension.capabilities.length"
                class="mt-1.5 flex flex-wrap gap-1"
                data-testid="conversation-plugin-capabilities"
              >
                <span
                  v-for="capability in extension.capabilities"
                  :key="capability"
                  class="rounded bg-surface-muted px-1.5 py-0.5 text-caption-sm text-fg-secondary"
                  >{{ capability }}</span
                >
              </span>
            </span>
          </label>
        </section>
        <ConversationMcpSelection
          v-if="availability"
          v-model="selection"
          :connections="availability.connections"
          :disabled="disabled"
        />
        <p
          v-if="
            availability &&
            !availability.plugins.length &&
            !availability.skills.length &&
            !availability.connections.length
          "
          class="py-2 text-caption text-fg-secondary"
        >
          {{ $t("spaces.conversation.extensions.empty") }}
        </p>
        <p
          v-for="diagnostic in availability?.diagnostics"
          :key="diagnostic"
          class="text-caption text-fg-warning"
        >
          {{ diagnostic }}
        </p>
      </section>
    </UiScrollArea>
    <footer class="border-t border-stroke-divider p-1.5">
      <UiButton
        size="sm"
        variant="ghost"
        class="w-full justify-start"
        @click="router.push({ path: '/settings', query: { pane: 'extensions' } })"
        >{{ $t("spaces.conversation.extensions.manage") }}</UiButton
      >
    </footer>
  </UiPopover>
</template>
