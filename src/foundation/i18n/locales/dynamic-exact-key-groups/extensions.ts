export const extensionsExactKeyGroups = [
  {
    owner: "features/extensions",
    reason: "Extension overview and endpoint configuration labels are selected from the active extension and its runtime configuration schema.",
    keys: [
      "extensions.overview.apps",
      "extensions.endpoint.configuration.headers",
      "extensions.endpoint.configuration.environment",
      "extensions.endpoint.configuration.addHeader",
      "extensions.endpoint.configuration.addVariable",
    ],
  },
] as const;
