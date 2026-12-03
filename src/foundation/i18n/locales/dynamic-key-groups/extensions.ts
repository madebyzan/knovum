export const extensionDynamicLocaleKeyGroups = [
  {
    prefix: "extensions.bundled.",
    owner: "features/extensions/plugins",
    reason: "A bundled extension manifest supplies the serialized package identifier used to select its name and description.",
  },
  {
    prefix: "extensions.overview.search.",
    owner: "features/extensions",
    reason: "The search input is selected by the active extension catalog category.",
  },
  {
    prefix: "extensions.overview.status.",
    owner: "features/extensions",
    reason: "Extension availability labels are selected from the runtime extension status.",
  },
] as const;
