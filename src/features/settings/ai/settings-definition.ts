import AiProvidersIcon from "../../../shared/ui/icons/AiProvidersIcon.vue";

export const AI_PROVIDERS_SETTINGS_DEFINITION = {
  id: "aiProviders",
  group: "ai",
  titleKey: "settings.ai.overview.title",
  descriptionKey: "settings.ai.overview.description",
  searchKeys: ["settings.ai.overview.description", "settings.ai.connections.title"],
  icon: AiProvidersIcon,
  locations: [
    {
      id: "settings-ai-providers",
      labelKey: "settings.ai.connections.title",
      descriptionKey: "settings.ai.connections.description",
    },
  ],
} as const;
