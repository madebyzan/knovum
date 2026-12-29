import { toast } from "vue-sonner";

import { openExternalUrl } from "../desktop/opener";
import { getErrorMessage } from "../errors/error-format";

const CLOUD_WEB_BASE_URL = import.meta.env.KNOVUM_CLOUD_WEB_URL.replace(/\/+$/, "");

export const DEFAULT_CLOUD_ACCOUNT_URL = `${CLOUD_WEB_BASE_URL}/account`;
export const DEFAULT_CLOUD_SUPPORT_URL = `${CLOUD_WEB_BASE_URL}/support`;
export const CLOUD_WEB_HOST = new URL(CLOUD_WEB_BASE_URL).host;

export function resolveHttpUrl(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;
  return trimmed;
}

export async function openSafeExternalUrl(raw?: string | null): Promise<boolean> {
  const url = resolveHttpUrl(raw);
  if (!url) return false;
  try {
    await openExternalUrl(url);
    return true;
  } catch (cause) {
    toast.error(getErrorMessage(cause));
    return false;
  }
}

export function campaignBadgeVariant(tone?: string | null): "warning" | "danger" | "accent" {
  if (tone === "warning") return "warning";
  if (tone === "critical") return "danger";
  return "accent";
}

export async function signOutWithToast(
  signOut: () => Promise<void>,
  successMessage: string,
): Promise<boolean> {
  try {
    await signOut();
    toast.success(successMessage);
    return true;
  } catch (cause) {
    toast.error(getErrorMessage(cause));
    return false;
  }
}

export function formatCloudTimestamp(raw: string, format: (date: Date) => string): string | null {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return format(date);
}
