import { DatabaseBackup } from "@lucide/vue";

export const BACKUP_SETTINGS_DEFINITION = {
  id: "backup",
  group: "data",
  titleKey: "settings.backup.title",
  descriptionKey: "settings.backup.description",
  searchKeys: ["settings.backup.backup.title", "settings.backup.restore.title"],
  icon: DatabaseBackup,
  locations: [
    {
      id: "settings-backup",
      labelKey: "settings.backup.backup.title",
      descriptionKey: "settings.backup.backup.description",
    },
    {
      id: "settings-restore",
      labelKey: "settings.backup.restore.title",
      descriptionKey: "settings.backup.restore.description",
    },
  ],
} as const;
