export const settingsAiExactKeyGroups = [
  {
    owner: "features/settings/ai",
    reason: "Local model state and action labels are selected from runtime catalogue, installation and selection results.",
    keys: [
      "settings.ai.localModels.configuredModel",
      "settings.ai.localModels.fixedModel",
      "settings.ai.localModels.download",
      "settings.ai.localModels.redownload",
      "settings.ai.localModels.ready",
      "settings.ai.localModels.invalid",
      "settings.ai.localModels.notInstalled",
      "settings.ai.localModels.selected",
      "settings.ai.localModels.selectedVoiceModel",
    ],
  },
] as const;
