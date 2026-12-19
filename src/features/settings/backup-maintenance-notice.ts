import { toast } from "vue-sonner";
import { z } from "zod";

import { logDesktopError } from "../../foundation/desktop/logger";
import { formatErrorDiagnostic, getErrorMessage } from "../../foundation/errors/error-format";
import { i18n } from "../../foundation/i18n/instance";
import { invokeCommand } from "../../foundation/ipc/invoke-command";
import {
  maintenanceOperations,
  maintenanceStatuses,
} from "../../shared/contracts/generated/settings/contract-values";
import type { MaintenanceReceipt } from "../../shared/contracts/generated/settings/MaintenanceReceipt";

const receiptSchema: z.ZodType<MaintenanceReceipt> = z
  .object({
    operation: z.enum(maintenanceOperations),
    status: z.enum(maintenanceStatuses),
    message: z.string(),
    credentialsReconfigurationRequired: z.boolean(),
    cleanupWarning: z.string().nullable(),
  })
  .strict();

export async function showBackupMaintenanceNotice(): Promise<void> {
  try {
    const raw = await invokeCommand<MaintenanceReceipt | null>("plugin:backup|get_maintenance_receipt");
    if (raw === null) return;
    const receipt = receiptSchema.parse(raw);
    const title = i18n.global.t(`settings.backup.receipt.${receipt.operation}.${receipt.status}`);
    const description =
      receipt.status === "failed"
        ? receipt.message
        : [
            i18n.global.t("settings.backup.receipt.exclusions"),
            ...(receipt.credentialsReconfigurationRequired
              ? [i18n.global.t("settings.backup.receipt.credentials")]
              : []),
            ...(receipt.cleanupWarning ? [receipt.cleanupWarning] : []),
          ].join("\n");
    const options = {
      description,
      duration: Infinity,
      action: {
        label: i18n.global.t("common.close"),
        onClick: () => void acknowledgeReceipt(),
      },
    };
    if (receipt.cleanupWarning) toast.warning(title, options);
    else if (receipt.status === "success") toast.success(title, options);
    else toast.error(title, options);
  } catch (error) {
    showReadFailure(error);
  }
}

async function acknowledgeReceipt() {
  try {
    await invokeCommand("plugin:backup|acknowledge_maintenance_receipt");
  } catch (error) {
    toast.error(i18n.global.t("settings.backup.receipt.acknowledgeFailed"), {
      id: "backup-receipt-acknowledge-failed",
      description: getErrorMessage(error),
      duration: Infinity,
      action: { label: i18n.global.t("common.retry"), onClick: () => void acknowledgeReceipt() },
    });
    void logDesktopError(`Failed to acknowledge backup maintenance receipt: ${formatErrorDiagnostic(error)}`);
  }
}

function showReadFailure(error: unknown) {
  toast.error(i18n.global.t("settings.backup.receipt.readFailed"), {
    id: "backup-receipt-read-failed",
    description: getErrorMessage(error),
    duration: Infinity,
    action: { label: i18n.global.t("common.retry"), onClick: () => void showBackupMaintenanceNotice() },
  });
  void logDesktopError(`Failed to read backup maintenance receipt: ${formatErrorDiagnostic(error)}`);
}
