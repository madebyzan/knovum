import { search } from "fast-fuzzy";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { getProductShortcuts } from "../../../foundation/shortcuts/shortcut-catalog";
import { useShortcutsStore } from "../../../foundation/shortcuts/shortcut-store";
import type { CommandCategory } from "../../../shared/contracts/app-command";
import { fuzzySearchThreshold } from "../../../shared/contracts/fuzzy-search-threshold";
import type { GlobalShortcutAction } from "../../../shared/contracts/generated/core/GlobalShortcutAction";

const CATEGORIES: readonly CommandCategory[] = ["general", "navigation", "canvas", "editing"];

const CATEGORY_LABEL_KEYS: Readonly<Record<CommandCategory, string>> = {
  general: "shell.shortcuts.categories.general",
  navigation: "shell.shortcuts.categories.navigation",
  canvas: "shell.shortcuts.categories.canvas",
  editing: "shell.shortcuts.categories.editing",
};

interface EditableShortcutBinding {
  id: string;
  title: string;
  description?: string;
  shortcut: string;
  category: CommandCategory;
  isGlobal?: boolean;
}

function isGlobalShortcutAction(value: string): value is GlobalShortcutAction {
  return value === "dictation" || value === "quick-capture";
}

export function useShortcutsEditor() {
  const { t } = useI18n();
  const shortcutsStore = useShortcutsStore();

  const query = shallowRef("");
  const recorderOpen = shallowRef(false);
  const recordingTarget = shallowRef<{
    id: string;
    title: string;
    currentChord?: string | undefined;
    isGlobal?: boolean | undefined;
  } | null>(null);

  const allCatalogCommands = computed<EditableShortcutBinding[]>(() => {
    return getProductShortcuts().map((item) => ({
      id: item.id,
      title: t(item.titleKey),
      shortcut: item.defaultShortcut,
      category: item.category,
    }));
  });

  const globalCommands = computed<EditableShortcutBinding[]>(() => {
    return getProductShortcuts()
      .filter((item) => item.isGlobal)
      .map((item) => {
        const entry: EditableShortcutBinding = {
          id: item.id,
          title: t(item.titleKey),
          shortcut: item.defaultShortcut,
          category: item.category,
          isGlobal: true,
        };
        if (item.descriptionKey) entry.description = t(item.descriptionKey);
        return entry;
      });
  });

  const inAppCommands = computed<EditableShortcutBinding[]>(() => {
    return getProductShortcuts()
      .filter((item) => !item.isGlobal)
      .map((item) => ({
        id: item.id,
        title: t(item.titleKey),
        shortcut: item.defaultShortcut,
        category: item.category,
      }));
  });

  const filteredCommands = computed(() => {
    const needle = query.value.trim();
    if (!needle) return inAppCommands.value;
    return search(needle, [...inAppCommands.value], {
      keySelector: (cmd) => `${cmd.title} ${shortcutsStore.getEffectiveShortcut(cmd.id, cmd.shortcut)}`,
      threshold: fuzzySearchThreshold(needle, 0.6),
    });
  });

  const groupedCommands = computed(() => {
    return CATEGORIES.map((cat) => ({
      category: cat,
      title: t(CATEGORY_LABEL_KEYS[cat]),
      commands: filteredCommands.value.filter((cmd) => cmd.category === cat),
    })).filter((group) => group.commands.length > 0);
  });

  function openRecorder(options: {
    id: string;
    title: string;
    currentChord?: string | undefined;
    scope: "local" | "global";
  }) {
    recordingTarget.value = {
      id: options.id,
      title: options.title,
      currentChord: options.currentChord,
      isGlobal: options.scope === "global",
    };
    recorderOpen.value = true;
  }

  async function handleSaveChord(chord: string) {
    if (!recordingTarget.value) return;
    const { id, isGlobal } = recordingTarget.value;
    try {
      if (isGlobal && isGlobalShortcutAction(id)) {
        const status = await shortcutsStore.setGlobalShortcut(id, chord);
        if (status.registered) {
          toast.success(t("settings.shortcuts.saved"));
        } else {
          toast.warning(status.error ?? t("settings.shortcuts.conflictWarning"));
        }
      } else {
        await shortcutsStore.setCustomShortcut(id, chord);
        toast.success(t("settings.shortcuts.saved"));
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function handleReset(shortcutId: string, scope: "local" | "global" = "local") {
    try {
      if (scope === "global" && isGlobalShortcutAction(shortcutId)) {
        await shortcutsStore.resetGlobalShortcut(shortcutId);
      } else {
        await shortcutsStore.resetCustomShortcut(shortcutId);
      }
      toast.success(t("settings.shortcuts.resetSuccess"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  async function handleResetAll() {
    try {
      await shortcutsStore.resetAll();
      toast.success(t("settings.shortcuts.resetAllSuccess"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  return {
    query,
    recorderOpen,
    recordingTarget,
    shortcutsStore,
    allCommands: allCatalogCommands,
    globalCommands,
    groupedCommands,
    openRecorder,
    handleSaveChord,
    handleReset,
    handleResetAll,
  };
}
