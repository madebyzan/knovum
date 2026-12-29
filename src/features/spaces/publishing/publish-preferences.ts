import { readStorageItem, writeStorageItem } from "../../../foundation/storage/local-storage";
import type { XAccountTier } from "./destinations/destination-spec";

const X_ACCOUNT_TIER_STORAGE_KEY = "knovum:publishing:x-account-tier";

export function readPreferredXAccountTier(): XAccountTier {
  return readStorageItem(X_ACCOUNT_TIER_STORAGE_KEY) === "premium" ? "premium" : "standard";
}

export function writePreferredXAccountTier(tier: XAccountTier): void {
  writeStorageItem(X_ACCOUNT_TIER_STORAGE_KEY, tier);
}
