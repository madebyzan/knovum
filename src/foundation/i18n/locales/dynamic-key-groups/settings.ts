export const settingsDynamicLocaleKeyGroups = [
  {
    prefix: "settings.ai.localModels.capabilities.",
    owner: "features/settings/ai",
    reason: "The model catalog supplies capability identifiers that drive capability labels.",
  },
  {
    prefix: "settings.ai.localModels.groups.",
    owner: "features/settings/ai",
    reason: "Local model catalog entries select their presentation group at runtime.",
  },
  {
    prefix: "settings.ai.localModels.modelDescriptions.",
    owner: "features/settings/ai",
    reason: "The installed model catalog selects descriptions by stable model identifier.",
  },
  {
    prefix: "settings.ai.localModels.categoryLabels.",
    owner: "features/settings/ai",
    reason: "Capability categories are selected from the local model catalog.",
  },
  {
    prefix: "settings.ai.localModels.filters.",
    owner: "features/settings/ai",
    reason: "The selected model filter determines the filter label key.",
  },
  {
    prefix: "settings.agents.connections.",
    owner: "features/settings/desktop-agents",
    reason: "The detected desktop Agent connection strategy selects its own setup guidance.",
  },
  {
    prefix: "settings.routing.routes.",
    owner: "features/settings/ai",
    reason: "Routing purposes select route labels and descriptions from the typed purpose catalog.",
  },
  {
    prefix: "settings.objectStorage.validation.",
    owner: "features/settings/object-storage",
    reason: "Object storage validation returns a field-specific validation code.",
  },
] as const;
