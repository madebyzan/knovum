import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";

import type { CloudCampaignItem } from "../../shared/contracts/generated/settings/CloudCampaignItem";
import { readStorageItem, writeStorageItem } from "../storage/local-storage";
import { fetchCloudCampaigns } from "./cloud-account-ipc";

const DISMISSED_STORAGE_KEY = "knovum.cloud.campaigns.dismissed.v1";

function readDismissedIds(): Set<string> {
  const raw = readStorageItem(DISMISSED_STORAGE_KEY);
  if (!raw) return new Set();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((entry): entry is string => typeof entry === "string"));
  } catch {
    return new Set();
  }
}

function writeDismissedIds(ids: ReadonlySet<string>) {
  writeStorageItem(DISMISSED_STORAGE_KEY, JSON.stringify([...ids]));
}

export const useCloudCampaignsStore = defineStore("cloud-campaigns", () => {
  const campaigns = shallowRef<readonly CloudCampaignItem[]>([]);
  const dismissedIds = ref<Set<string>>(readDismissedIds());
  const sessionDismissedIds = ref<Set<string>>(new Set());
  const loading = shallowRef(false);
  let lastTierKey: string | undefined;
  let requestSequence = 0;
  let pendingFetch: Promise<readonly CloudCampaignItem[]> | undefined;

  function isVisible(campaign: CloudCampaignItem): boolean {
    if (sessionDismissedIds.value.has(campaign.id)) return false;
    if (campaign.frequency !== "persistent" && dismissedIds.value.has(campaign.id)) return false;
    return true;
  }

  const sidebarSpotlights = computed(() =>
    campaigns.value.filter((campaign) => campaign.placement === "sidebar_card" && isVisible(campaign)),
  );

  const activeCampaignDialog = computed(
    () =>
      campaigns.value.find((campaign) => campaign.placement === "feature_modal" && isVisible(campaign)) ??
      null,
  );

  async function refresh(tier?: string): Promise<readonly CloudCampaignItem[]> {
    const normalizedTier = tier?.trim() || undefined;
    const tierKey = normalizedTier ?? "__anon__";
    if (pendingFetch && lastTierKey === tierKey) return pendingFetch;
    lastTierKey = tierKey;
    const sequence = ++requestSequence;
    loading.value = true;
    const request = fetchCloudCampaigns(normalizedTier)
      .then((fetchedCampaigns) => {
        if (sequence === requestSequence) {
          campaigns.value = fetchedCampaigns;
        }
        return campaigns.value;
      })
      .catch(() => campaigns.value)
      .finally(() => {
        if (sequence === requestSequence) {
          loading.value = false;
          pendingFetch = undefined;
        }
      });
    pendingFetch = request;
    return request;
  }

  function persistDismissal(campaignId: string) {
    if (!dismissedIds.value.has(campaignId)) {
      const next = new Set(dismissedIds.value);
      next.add(campaignId);
      dismissedIds.value = next;
    }
    const stored = readDismissedIds();
    if (!stored.has(campaignId)) {
      stored.add(campaignId);
      writeDismissedIds(stored);
    }
  }

  function dismiss(campaign: CloudCampaignItem) {
    const nextSession = new Set(sessionDismissedIds.value);
    nextSession.add(campaign.id);
    sessionDismissedIds.value = nextSession;
    if (campaign.frequency !== "persistent") {
      persistDismissal(campaign.id);
    }
  }

  function markPresented(campaign: CloudCampaignItem) {
    if (campaign.frequency !== "once") return;
    const stored = readDismissedIds();
    if (stored.has(campaign.id)) return;
    stored.add(campaign.id);
    writeDismissedIds(stored);
  }

  return {
    campaigns,
    loading,
    sidebarSpotlights,
    activeCampaignDialog,
    refresh,
    dismiss,
    markPresented,
  };
});
