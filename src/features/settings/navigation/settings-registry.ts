import {
  Activity,
  Archive,
  AudioLines,
  Bell,
  Info,
  HardDrive,
  Keyboard,
  MonitorCog,
  Terminal,
} from "@lucide/vue";
import type { Component } from "vue";

import ModularExtensionIcon from "../../../shared/ui/icons/ModularExtensionIcon.vue";
import { ACCOUNT_SETTINGS_DEFINITION } from "../account/settings-definition";
import { AI_ROUTING_SETTINGS_DEFINITION } from "../ai/routing-settings-definition";
import { AI_PROVIDERS_SETTINGS_DEFINITION } from "../ai/settings-definition";
import { BACKUP_SETTINGS_DEFINITION } from "../backup/settings-definition";
import { LOCAL_GATEWAY_SETTINGS_DEFINITION } from "../local-gateway/settings-definition";
import { OBJECT_STORAGE_SETTINGS_DEFINITION } from "../object-storage/settings-definition";
import type { SettingsPaneId } from "./settings-pane";

type SettingsGroupId = "general" | "ai" | "integrations" | "data" | "information";

interface SettingsDefinition {
  id: SettingsPaneId;
  group: SettingsGroupId;
  titleKey: string;
  descriptionKey: string;
  searchKeys: readonly string[];
  icon: Component;
  locations?: readonly { id: string; labelKey: string; descriptionKey: string }[];
}

export const SETTINGS_REGISTRY: readonly SettingsDefinition[] = [
  ACCOUNT_SETTINGS_DEFINITION,
  {
    id: "appearance",
    group: "general",
    titleKey: "settings.appearance.title",
    descriptionKey: "settings.appearance.description",
    searchKeys: ["settings.appearance.description"],
    icon: MonitorCog,
    locations: [
      {
        id: "settings-appearance-theme",
        labelKey: "settings.appearance.theme.label",
        descriptionKey: "settings.appearance.theme.description",
      },
      {
        id: "settings-appearance-text-size",
        labelKey: "settings.appearance.textSize.label",
        descriptionKey: "settings.appearance.textSize.description",
      },
      {
        id: "settings-appearance-density",
        labelKey: "settings.appearance.density.label",
        descriptionKey: "settings.appearance.density.description",
      },
      {
        id: "settings-appearance-language",
        labelKey: "settings.appearance.language.label",
        descriptionKey: "settings.appearance.language.description",
      },
      {
        id: "settings-appearance-canvas-pattern",
        labelKey: "settings.appearance.canvas.pattern.label",
        descriptionKey: "settings.appearance.canvas.pattern.description",
      },
      {
        id: "settings-appearance-restore-workspace",
        labelKey: "settings.appearance.startup.restoreWorkspace.label",
        descriptionKey: "settings.appearance.startup.restoreWorkspace.description",
      },
    ],
  },
  {
    id: "notifications",
    group: "general",
    titleKey: "settings.notifications.title",
    descriptionKey: "settings.notifications.description",
    searchKeys: ["settings.notifications.backgroundTasks.label"],
    icon: Bell,
    locations: [
      {
        id: "settings-background-task-notifications",
        labelKey: "settings.notifications.backgroundTasks.label",
        descriptionKey: "settings.notifications.backgroundTasks.description",
      },
    ],
  },
  {
    id: "shortcuts",
    group: "general",
    titleKey: "settings.shortcuts.title",
    descriptionKey: "settings.shortcuts.description",
    searchKeys: ["settings.shortcuts.global.title", "settings.shortcuts.dictation.label"],
    icon: Keyboard,
  },
  AI_ROUTING_SETTINGS_DEFINITION,
  AI_PROVIDERS_SETTINGS_DEFINITION,
  {
    id: "localModels",
    group: "ai",
    titleKey: "settings.ai.localModels.title",
    descriptionKey: "settings.ai.localModels.description",
    searchKeys: ["settings.ai.localModels.description"],
    icon: HardDrive,
  },
  {
    id: "voices",
    group: "ai",
    titleKey: "spaces.speech.library.title",
    descriptionKey: "spaces.speech.library.description",
    searchKeys: [
      "spaces.speech.reference.title",
      "spaces.speech.voice.clone.fromReference",
      "spaces.speech.voice.design.action",
    ],
    icon: AudioLines,
  },
  {
    id: "desktopAgents",
    group: "integrations",
    titleKey: "settings.agents.title",
    descriptionKey: "settings.agents.description",
    searchKeys: ["settings.agents.description"],
    icon: Terminal,
    locations: [
      {
        id: "settings-desktop-agents",
        labelKey: "settings.agents.title",
        descriptionKey: "settings.agents.description",
      },
    ],
  },
  {
    id: "extensions",
    group: "integrations",
    titleKey: "extensions.overview.title",
    descriptionKey: "extensions.overview.description",
    searchKeys: [
      "extensions.overview.plugins",
      "extensions.overview.skills",
      "extensions.overview.connectors",
    ],
    icon: ModularExtensionIcon,
  },
  LOCAL_GATEWAY_SETTINGS_DEFINITION,
  BACKUP_SETTINGS_DEFINITION,
  OBJECT_STORAGE_SETTINGS_DEFINITION,
  {
    id: "archivedSpaces",
    group: "data",
    titleKey: "settings.archivedSpaces.title",
    descriptionKey: "settings.archivedSpaces.description",
    searchKeys: ["settings.archivedSpaces.description"],
    icon: Archive,
  },
  {
    id: "usage",
    group: "information",
    titleKey: "settings.usage.title",
    descriptionKey: "settings.usage.description",
    searchKeys: ["settings.usage.activity.title", "settings.usage.tokens.total"],
    icon: Activity,
  },
  {
    id: "about",
    group: "information",
    titleKey: "settings.general.about.title",
    descriptionKey: "settings.general.about.description",
    searchKeys: [
      "settings.general.about.description",
      "settings.general.analytics.title",
      "settings.general.analytics.enabled",
    ],
    icon: Info,
  },
] as const;

export const TITLE_KEY_BY_SETTINGS_GROUP: Record<SettingsGroupId, string> = {
  general: "settings.general.groups.general",
  ai: "settings.general.groups.ai",
  integrations: "settings.general.groups.integrations",
  data: "settings.general.groups.data",
  information: "settings.general.groups.information",
};

export function getSettingsDefinition(paneId: SettingsPaneId) {
  return SETTINGS_REGISTRY.find((definition) => definition.id === paneId)!;
}
