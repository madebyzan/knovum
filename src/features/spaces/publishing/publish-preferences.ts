import { uniq } from "es-toolkit";
import { z } from "zod";

import { readStorageItem, writeStorageItem } from "../../../foundation/storage/local-storage";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { SOCIAL_PLATFORM_CATALOG } from "./destinations/catalog";
import type { XAccountTier } from "./destinations/destination-spec";

const X_ACCOUNT_TIER_STORAGE_KEY = "knovum:publishing:x-account-tier";
const PREFERRED_PLATFORMS_STORAGE_KEY = "knovum:publishing:selected-platforms";
const VALID_PLATFORM_IDS = new Set<string>(SOCIAL_PLATFORM_CATALOG.map((spec) => spec.id));
const persistedPlatformsSchema = z.array(z.string());

export function readPreferredXAccountTier(): XAccountTier {
  return readStorageItem(X_ACCOUNT_TIER_STORAGE_KEY) === "premium" ? "premium" : "standard";
}

export function writePreferredXAccountTier(tier: XAccountTier): void {
  writeStorageItem(X_ACCOUNT_TIER_STORAGE_KEY, tier);
}

export function readPreferredPublishPlatforms(): SocialPlatformId[] {
  const raw = readStorageItem(PREFERRED_PLATFORMS_STORAGE_KEY);
  if (!raw) return ["x"];
  try {
    const parsed = persistedPlatformsSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return ["x"];
    const valid = uniq(parsed.data.filter((id): id is SocialPlatformId => VALID_PLATFORM_IDS.has(id)));
    return valid.length > 0 ? valid : ["x"];
  } catch {
    return ["x"];
  }
}

export function writePreferredPublishPlatforms(platforms: readonly SocialPlatformId[]): void {
  if (platforms.length === 0) return;
  writeStorageItem(PREFERRED_PLATFORMS_STORAGE_KEY, JSON.stringify(uniq(platforms)));
}
