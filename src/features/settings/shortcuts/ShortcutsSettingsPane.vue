<script setup lang="ts">
import { AlertTriangle, RotateCcw } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import type { GlobalShortcutAction } from "../../../shared/contracts/generated/core/GlobalShortcutAction";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSearchInput from "../../../shared/ui/UiSearchInput.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import KeybindingRecorder from "./KeybindingRecorder.vue";
import ShortcutBinding from "./ShortcutBinding.vue";
import { useShortcutsEditor } from "./use-shortcuts-editor";

const { t } = useI18n();
const {
  query,
  recorderOpen,
  recordingTarget,
  shortcutsStore,
  allCommands,
  globalCommands,
  groupedCommands,
  openRecorder,
  handleSaveChord,
  handleReset,
  handleResetAll,
} = useShortcutsEditor();

function statusForGlobal(id: string) {
  return shortcutsStore.globalStatuses[id as GlobalShortcutAction];
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex items-center justify-between gap-4">
      <UiSearchInput v-model="query" class="max-w-xs" :placeholder="t('shell.shortcuts.search')" />
      <UiButton variant="secondary" size="sm" @click="handleResetAll">
        <RotateCcw class="size-3.5" />
        {{ t("settings.shortcuts.resetAll") }}
      </UiButton>
    </div>

    <!-- Global Shortcuts Section -->
    <UiSettingsSection
      :title="t('settings.shortcuts.global.title')"
      :description="t('settings.shortcuts.global.description')"
    >
      <template v-for="cmd in globalCommands" :key="cmd.id">
        <div
          v-if="statusForGlobal(cmd.id) && !statusForGlobal(cmd.id)?.registered"
          class="mb-3 flex items-start gap-2.5 rounded-lg border border-stroke-warning bg-surface-warning-subtle p-3 text-caption text-fg-warning"
        >
          <AlertTriangle class="size-4 shrink-0 translate-y-0.5" />
          <div class="leading-relaxed">
            {{ statusForGlobal(cmd.id)?.error ?? t("settings.shortcuts.conflictWarning") }}
          </div>
        </div>

        <ShortcutBinding
          :id="cmd.id"
          :title="cmd.title"
          :description="cmd.description"
          :shortcut="shortcutsStore.getEffectiveShortcut(cmd.id, cmd.shortcut)"
          :customized="shortcutsStore.isCustomized(cmd.id)"
          :edit-label="t('settings.shortcuts.edit')"
          :reset-label="t('settings.shortcuts.reset')"
          :customized-label="t('settings.shortcuts.customized')"
          @edit="
            openRecorder({
              id: cmd.id,
              title: cmd.title,
              currentChord: shortcutsStore.getEffectiveShortcut(cmd.id, cmd.shortcut),
              scope: 'global',
            })
          "
          @reset="handleReset(cmd.id, 'global')"
        />
      </template>
    </UiSettingsSection>

    <!-- In-App Shortcuts Section -->
    <UiSettingsSection
      v-for="group in groupedCommands"
      :key="group.category"
      :title="group.title"
      :description="t('settings.shortcuts.inApp.description')"
    >
      <ShortcutBinding
        v-for="cmd in group.commands"
        :id="cmd.id"
        :key="cmd.id"
        :title="cmd.title"
        :shortcut="shortcutsStore.getEffectiveShortcut(cmd.id, cmd.shortcut)"
        :customized="shortcutsStore.isCustomized(cmd.id)"
        :edit-label="t('settings.shortcuts.edit')"
        :reset-label="t('settings.shortcuts.reset')"
        :customized-label="t('settings.shortcuts.customized')"
        @edit="
          openRecorder({
            id: cmd.id,
            title: cmd.title,
            currentChord: shortcutsStore.getEffectiveShortcut(cmd.id, cmd.shortcut),
            scope: 'local',
          })
        "
        @reset="handleReset(cmd.id, 'local')"
      />
    </UiSettingsSection>

    <KeybindingRecorder
      v-if="recordingTarget"
      v-model:open="recorderOpen"
      :title="recordingTarget.title"
      :target-command-id="recordingTarget.id"
      :current-chord="recordingTarget.currentChord"
      :commands="allCommands"
      @save="handleSaveChord"
    />
  </div>
</template>
