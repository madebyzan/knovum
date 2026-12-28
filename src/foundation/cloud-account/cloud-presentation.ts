import { toast } from "vue-sonner";

import { openExternalUrl } from "../desktop/opener";
import { getErrorMessage } from "../errors/error-format";

export const DEFAULT_CLOUD_ACCOUNT_URL = "https://knovum.app/account";
export const DEFAULT_CLOUD_SUPPORT_URL = "https://knovum.app/support";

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

export function formatCloudTier(tier?: string | null): string {
  if (tier === "pro") return "Pro";
  if (tier === "team") return "Team";
  return "Free";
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
