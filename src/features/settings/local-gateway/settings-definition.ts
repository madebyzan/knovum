import { Radio } from "@lucide/vue";

export const LOCAL_GATEWAY_SETTINGS_DEFINITION = {
  id: "localGateway",
  group: "integrations",
  titleKey: "settings.localGateway.title",
  descriptionKey: "settings.localGateway.description",
  searchKeys: [
    "settings.localGateway.description",
    "settings.localGateway.service.title",
    "settings.localGateway.clients.title",
    "settings.localGateway.pairing.title",
    "settings.localGateway.audit.title",
  ],
  icon: Radio,
  locations: [
    {
      id: "settings-local-gateway-service",
      labelKey: "settings.localGateway.service.title",
      descriptionKey: "settings.localGateway.service.description",
    },
    {
      id: "settings-local-gateway-clients",
      labelKey: "settings.localGateway.clients.title",
      descriptionKey: "settings.localGateway.clients.description",
    },
    {
      id: "settings-local-gateway-audit",
      labelKey: "settings.localGateway.audit.title",
      descriptionKey: "settings.localGateway.audit.description",
    },
  ],
} as const;
