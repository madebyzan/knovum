import { Cable } from "@lucide/vue";

export const MCP_ACCESS_SETTINGS_DEFINITION = {
  id: "mcpAccess",
  group: "ai",
  titleKey: "settings.mcpAccess.title",
  descriptionKey: "settings.mcpAccess.description",
  searchKeys: ["settings.mcpAccess.enabled.label", "settings.mcpAccess.clients.title"],
  icon: Cable,
  locations: [
    {
      id: "settings-mcp-access",
      labelKey: "settings.mcpAccess.enabled.label",
      descriptionKey: "settings.mcpAccess.enabled.description",
    },
  ],
} as const;
