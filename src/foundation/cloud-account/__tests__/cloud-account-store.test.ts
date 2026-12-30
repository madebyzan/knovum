import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { deferred } from "../../../shared/__tests__/support/deferred";
import type { CloudAccountSnapshot } from "../../../shared/contracts/generated/settings/CloudAccountSnapshot";

const ipc = vi.hoisted(() => ({
  fetchCloudAccountSnapshot: vi.fn<() => Promise<CloudAccountSnapshot>>(),
  listenCloudAccountChanged: vi.fn<() => Promise<() => void>>(),
  startCloudBrowserAuth: vi.fn<() => Promise<{ authorizationUrl: string }>>(),
  completeCloudAuthCode: vi.fn<(code: string) => Promise<CloudAccountSnapshot>>(),
  signOutCloudAccount: vi.fn<() => Promise<void>>(),
  revokeCloudDevice: vi.fn<(deviceId: string) => Promise<void>>(),
}));

vi.mock("../cloud-account-ipc", () => ipc);

import { useCloudAccountStore } from "../cloud-account-store";

function makeSignedInSnapshot(): CloudAccountSnapshot {
  return {
    signedIn: true,
    apiBaseUrl: "https://api.knovum.app",
    webAccountUrl: "https://knovum.app/account",
    webSupportUrl: "https://knovum.app/support",
    user: {
      id: "user-1",
      email: "user@example.com",
      name: "Test User",
      image: null,
      emailVerified: true,
    },
    entitlements: null,
    flags: { referralsEnabled: false },
    devices: [],
  } as unknown as CloudAccountSnapshot;
}

describe("useCloudAccountStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActivePinia(createPinia());
  });

  it("retries ensureLoaded after a transient initial failure instead of poisoning loaded state", async () => {
    ipc.listenCloudAccountChanged.mockResolvedValue(() => {});
    ipc.fetchCloudAccountSnapshot
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(makeSignedInSnapshot());

    const store = useCloudAccountStore();
    await store.ensureLoaded();

    expect(store.loaded).toBe(false);
    expect(store.loadError).toBeInstanceOf(Error);
    expect(store.signedIn).toBe(false);

    await store.ensureLoaded();

    expect(ipc.fetchCloudAccountSnapshot).toHaveBeenCalledTimes(2);
    expect(store.loaded).toBe(true);
    expect(store.loadError).toBeUndefined();
    expect(store.signedIn).toBe(true);
    expect(store.user?.email).toBe("user@example.com");
  });

  it("cleans up the cloud account event listener when the store is disposed", async () => {
    const subscription = deferred<() => void>();
    const unlisten = vi.fn<() => void>();
    ipc.listenCloudAccountChanged.mockReturnValue(subscription.promise);
    ipc.fetchCloudAccountSnapshot.mockResolvedValue(makeSignedInSnapshot());

    const store = useCloudAccountStore();
    void store.ensureLoaded();
    store.$dispose();

    subscription.resolve(unlisten);
    await Promise.resolve();
    await Promise.resolve();

    expect(unlisten).toHaveBeenCalledTimes(1);
  });
});
