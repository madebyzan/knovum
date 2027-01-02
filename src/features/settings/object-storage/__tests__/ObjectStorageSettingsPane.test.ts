import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ObjectStorageSettings } from "../../../../shared/contracts/generated/settings/ObjectStorageSettings";

const saveObjectStorageSettings = vi.hoisted(() =>
  vi.fn<(settings: ObjectStorageSettings) => Promise<void>>(),
);
const loadObjectStorageSettings = vi.hoisted(() => vi.fn<() => Promise<ObjectStorageSettings | null>>());
const clearObjectStorageSettings = vi.hoisted(() => vi.fn<() => Promise<void>>());
const testObjectStorageConnection = vi.hoisted(() => vi.fn<() => Promise<void>>());
const isSecretConfigured = vi.hoisted(() => vi.fn<(key: string) => Promise<boolean>>());
const cloudAccountState = vi.hoisted(() => ({ signedIn: false }));

vi.mock("../../../../foundation/cloud-account/cloud-account-store", () => ({
  useCloudAccountStore: () => cloudAccountState,
}));

vi.mock("../store/object-storage-settings", () => ({
  OBJECT_STORAGE_ACCESS_KEY_ID: "storage.ak",
  OBJECT_STORAGE_SECRET_ACCESS_KEY: "storage.sk",
  loadObjectStorageSettings,
  saveObjectStorageSettings,
  clearObjectStorageSettings,
  testObjectStorageConnection,
}));

vi.mock("../../../../foundation/secrets/secret-store", () => ({
  isSecretConfigured,
  setSecret: vi.fn<(key: string, secret: string) => Promise<void>>(),
}));

vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (k: string) => k }),
}));

vi.mock("../../../../shared/ui/toast", () => ({
  toast: { error: vi.fn<(msg: string) => void>(), success: vi.fn<(msg: string) => void>() },
}));

import ObjectStorageSettingsPane from "../ObjectStorageSettingsPane.vue";

describe("ObjectStorageSettingsPane", () => {
  let headerActions: HTMLDivElement;

  const testButton = () =>
    [...headerActions.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("settings.objectStorage.actions.test"),
    )!;

  beforeEach(() => {
    vi.clearAllMocks();
    headerActions = document.createElement("div");
    headerActions.id = "settings-header-actions";
    document.body.appendChild(headerActions);

    loadObjectStorageSettings.mockResolvedValue(null);
    saveObjectStorageSettings.mockResolvedValue(undefined);
    testObjectStorageConnection.mockResolvedValue(undefined);
    isSecretConfigured.mockResolvedValue(false);
    cloudAccountState.signedIn = false;
  });

  afterEach(() => {
    headerActions.remove();
  });

  it("does not render manual save buttons in the settings pane", async () => {
    const wrapper = mount(ObjectStorageSettingsPane);
    await flushPromises();

    const buttons = wrapper.findAll("button");
    const saveButtons = buttons.filter(
      (btn) =>
        btn.text().includes("common.save") || btn.text().includes("settings.objectStorage.actions.save"),
    );
    expect(saveButtons).toHaveLength(0);
  });

  it("auto-saves configuration when all required fields are filled and blurred", async () => {
    const wrapper = mount(ObjectStorageSettingsPane);
    await flushPromises();

    const inputs = wrapper.findAll("input");
    // Endpoint
    await inputs[0]!.setValue("https://cos.ap-guangzhou.myqcloud.com");
    await inputs[0]!.trigger("blur");
    expect(saveObjectStorageSettings).not.toHaveBeenCalled();

    // Region
    await inputs[1]!.setValue("ap-guangzhou");
    await inputs[1]!.trigger("blur");
    expect(saveObjectStorageSettings).not.toHaveBeenCalled();

    // Bucket
    await inputs[2]!.setValue("my-bucket");
    await inputs[2]!.trigger("blur");

    expect(saveObjectStorageSettings).toHaveBeenCalledWith({
      endpoint: "https://cos.ap-guangzhou.myqcloud.com",
      region: "ap-guangzhou",
      bucket: "my-bucket",
      publicBaseUrl: null,
    });
  });

  it("keeps validation silent until a field is touched", async () => {
    const wrapper = mount(ObjectStorageSettingsPane);
    await flushPromises();

    const inputs = wrapper.findAll("input");
    await inputs[0]!.setValue("https://cos.ap-guangzhou.myqcloud.com");
    await inputs[0]!.trigger("blur");
    expect(wrapper.text()).not.toContain("settings.objectStorage.validation");

    await inputs[1]!.trigger("blur");
    expect(wrapper.text()).toContain("settings.objectStorage.validation.regionRequired");
  });

  it("disables Test connection until both credentials are stored", async () => {
    loadObjectStorageSettings.mockResolvedValue({
      endpoint: "https://cos.ap-guangzhou.myqcloud.com",
      region: "ap-guangzhou",
      bucket: "my-bucket",
      publicBaseUrl: null,
    });
    isSecretConfigured.mockResolvedValue(false);
    mount(ObjectStorageSettingsPane);
    await flushPromises();

    expect(testButton().disabled).toBe(true);
  });

  it("enables Test connection from live field values without requiring a save", async () => {
    isSecretConfigured.mockResolvedValue(true);
    const wrapper = mount(ObjectStorageSettingsPane);
    await flushPromises();

    const inputs = wrapper.findAll("input");
    await inputs[0]!.setValue("https://cos.ap-guangzhou.myqcloud.com");
    await inputs[1]!.setValue("ap-guangzhou");
    await inputs[2]!.setValue("my-bucket");

    expect(testButton().disabled).toBe(false);
  });

  it("shows Knovum Cloud status when signed in without a custom bucket and custom status once configured", async () => {
    cloudAccountState.signedIn = true;
    isSecretConfigured.mockResolvedValue(true);
    const wrapper = mount(ObjectStorageSettingsPane);
    await flushPromises();

    expect(headerActions.textContent).toContain("settings.objectStorage.status.cloud");

    const inputs = wrapper.findAll("input");
    await inputs[0]!.setValue("https://cos.ap-guangzhou.myqcloud.com");
    await inputs[1]!.setValue("ap-guangzhou");
    await inputs[2]!.setValue("my-bucket");

    expect(headerActions.textContent).toContain("settings.objectStorage.status.custom");
  });

  it("offers Reset only when custom storage is configured and clears it", async () => {
    loadObjectStorageSettings.mockResolvedValue({
      endpoint: "https://cos.ap-guangzhou.myqcloud.com",
      region: "ap-guangzhou",
      bucket: "my-bucket",
      publicBaseUrl: null,
    });
    clearObjectStorageSettings.mockResolvedValue(undefined);
    mount(ObjectStorageSettingsPane);
    await flushPromises();

    const reset = [...headerActions.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("common.reset"),
    );
    expect(reset).toBeDefined();
    reset!.click();
    await flushPromises();

    expect(clearObjectStorageSettings).toHaveBeenCalledTimes(1);
    expect(
      [...headerActions.querySelectorAll("button")].some((btn) => btn.textContent?.includes("common.reset")),
    ).toBe(false);
  });
});
