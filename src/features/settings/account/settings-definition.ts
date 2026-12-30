import { CircleUserRound } from "@lucide/vue";

export const ACCOUNT_SETTINGS_DEFINITION = {
  id: "account",
  group: "general",
  titleKey: "settings.account.title",
  descriptionKey: "settings.account.description",
  searchKeys: ["settings.account.description"],
  icon: CircleUserRound,
  locations: [
    {
      id: "settings-account-overview",
      labelKey: "settings.account.title",
      descriptionKey: "settings.account.description",
    },
  ],
} as const;
