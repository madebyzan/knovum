export const settingsBackupExactKeyGroups = [
  {
    owner: "features/settings/backup",
    reason: "Backup and restore receipts select success or failure copy from the completed runtime operation.",
    keys: [
      "settings.backup.receipt.backup.success",
      "settings.backup.receipt.backup.failed",
      "settings.backup.receipt.restore.success",
      "settings.backup.receipt.restore.failed",
    ],
  },
] as const;
