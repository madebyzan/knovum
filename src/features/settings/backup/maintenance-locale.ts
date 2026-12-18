/**
 * Explicit locale-key lookup for the backup/restore data-maintenance flow.
 *
 * Kept as a literal table (rather than building the key with a template
 * string like `settings.backup.${operation}.confirm.title`) so every key is a
 * real string literal that tooling can find references to and rename, and
 * so the i18n completeness check doesn't need a manual `dynamic-keys.ts`
 * whitelist entry for this family of keys.
 */
import type { MaintenanceOperation } from "../../../shared/contracts/generated/settings/MaintenanceOperation";

export type DataMaintenanceOperation = MaintenanceOperation;

export const LOCALE_KEYS_BY_DATA_MAINTENANCE_OPERATION: Record<
  DataMaintenanceOperation,
  { action: string; failed: string; confirmTitle: string; confirmDescription: string }
> = {
  backup: {
    action: "settings.backup.backup.action",
    failed: "settings.backup.backup.failed",
    confirmTitle: "settings.backup.backup.confirm.title",
    confirmDescription: "settings.backup.backup.confirm.description",
  },
  restore: {
    action: "settings.backup.restore.action",
    failed: "settings.backup.restore.failed",
    confirmTitle: "settings.backup.restore.confirm.title",
    confirmDescription: "settings.backup.restore.confirm.description",
  },
};
