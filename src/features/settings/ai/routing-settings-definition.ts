import { Route } from "@lucide/vue";

export const AI_ROUTING_SETTINGS_DEFINITION = {
  id: "aiRouting",
  group: "ai",
  titleKey: "settings.routing.title",
  descriptionKey: "settings.routing.description",
  searchKeys: [
    "settings.routing.description",
    "settings.routing.capabilities.title",
    "settings.routing.media.title",
  ],
  icon: Route,
  locations: [
    {
      id: "settings-ai-routing",
      labelKey: "settings.routing.capabilities.title",
      descriptionKey: "settings.routing.capabilities.description",
    },
    {
      id: "settings-ai-media-routing",
      labelKey: "settings.routing.media.title",
      descriptionKey: "settings.routing.media.description",
    },
  ],
} as const;
