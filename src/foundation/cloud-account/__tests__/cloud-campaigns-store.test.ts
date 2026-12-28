import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CloudCampaignItem } from "../../../shared/contracts/generated/settings/CloudCampaignItem";
import * as CloudAccountIpc from "../cloud-account-ipc";
import { useCloudCampaignsStore } from "../cloud-campaigns-store";

vi.mock("../cloud-account-ipc", () => ({
  fetchCloudCampaigns: vi.fn<() => Promise<CloudCampaignItem[]>>(),
}));

function makeCampaign(overrides: Partial<CloudCampaignItem>): CloudCampaignItem {
  return {
    id: "camp-1",
    name: "Release",
    priority: 100,
    surface: "desktop",
    placement: "sidebar_card",
    tone: "neutral",
    modalLayout: "stacked",
    badge: "New",
    title: "Campaign Title",
    description: "Description",
    highlights: [],
    imageUrl: null,
    ctaLabel: "Learn more",
    ctaUrl: "https://knovum.app/changelog",
    tierTarget: "all",
    frequency: "dismissible",
    ...overrides,
  };
}

beforeEach(() => {
  setActivePinia(createPinia());
  globalThis.localStorage?.clear();
  vi.clearAllMocks();
});

describe("useCloudCampaignsStore", () => {
  it("separates sidebar cards and feature modals and respects dismissal frequencies", async () => {
    const sidebarCard = makeCampaign({ id: "card-1", placement: "sidebar_card", frequency: "dismissible" });
    const persistentCard = makeCampaign({
      id: "card-2",
      placement: "sidebar_card",
      frequency: "persistent",
    });
    const onceModal = makeCampaign({ id: "modal-1", placement: "feature_modal", frequency: "once" });

    vi.mocked(CloudAccountIpc.fetchCloudCampaigns).mockResolvedValue([
      sidebarCard,
      persistentCard,
      onceModal,
    ]);

    const store = useCloudCampaignsStore();
    await store.refresh("free");

    expect(store.sidebarSpotlights.map((c) => c.id)).toEqual(["card-1", "card-2"]);
    expect(store.activeCampaignDialog?.id).toBe("modal-1");

    // Marking a "once" modal as presented keeps it open this session, while persisting to localStorage.
    store.markPresented(onceModal);
    expect(store.activeCampaignDialog?.id).toBe("modal-1");

    // Dismissing dismissible & persistent cards removes them for this session.
    store.dismiss(sidebarCard);
    store.dismiss(persistentCard);
    expect(store.sidebarSpotlights).toEqual([]);

    // Next session: "dismissible" and presented "once" stay hidden, while "persistent" returns.
    setActivePinia(createPinia());
    const reloaded = useCloudCampaignsStore();
    await reloaded.refresh("free");
    expect(reloaded.sidebarSpotlights.map((c) => c.id)).toEqual(["card-2"]);
    expect(reloaded.activeCampaignDialog).toBeNull();
  });

  it("ignores stale out-of-order refresh responses", async () => {
    let resolveFirst!: (items: CloudCampaignItem[]) => void;
    let resolveSecond!: (items: CloudCampaignItem[]) => void;

    vi.mocked(CloudAccountIpc.fetchCloudCampaigns)
      .mockReturnValueOnce(
        new Promise<CloudCampaignItem[]>((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<CloudCampaignItem[]>((resolve) => {
          resolveSecond = resolve;
        }),
      );

    const store = useCloudCampaignsStore();
    const first = store.refresh("anonymous");
    const second = store.refresh("pro");

    resolveSecond([makeCampaign({ id: "pro-card", title: "Pro Offer" })]);
    await second;
    expect(store.sidebarSpotlights.map((c) => c.id)).toEqual(["pro-card"]);

    resolveFirst([makeCampaign({ id: "anon-card", title: "Sign in" })]);
    await first;
    expect(store.sidebarSpotlights.map((c) => c.id)).toEqual(["pro-card"]);
  });
});
