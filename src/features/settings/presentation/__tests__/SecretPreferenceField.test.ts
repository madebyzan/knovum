import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const isSecretConfigured = vi.hoisted(() => vi.fn<(key: string) => Promise<boolean>>());
const setSecret = vi.hoisted(() => vi.fn<(key: string, value: string) => Promise<void>>());

vi.mock("../../../../foundation/secrets/secret-store", () => ({
  isSecretConfigured,
  setSecret,
}));
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("../../../../shared/ui/toast", () => ({
  toast: { error: vi.fn<(message: string) => void>(), success: vi.fn<(message: string) => void>() },
}));

import SecretPreferenceField from "../SecretPreferenceField.vue";

describe("SecretPreferenceField", () => {
  beforeEach(() => {
    isSecretConfigured.mockReset().mockResolvedValue(false);
    setSecret.mockReset().mockResolvedValue(undefined);
  });

  it("inspects stored credential presence without pulling plaintext into the input or rendering a remove button", async () => {
    isSecretConfigured.mockResolvedValue(true);
    const wrapper = mount(SecretPreferenceField, { props: { label: "API key", secretKey: "ai.key" } });
    await flushPromises();
    expect(isSecretConfigured).toHaveBeenCalledWith("ai.key");
    expect((wrapper.get("input").element as HTMLInputElement).value).toBe("");
    expect(wrapper.get("input").attributes("placeholder")).toBe("settings.credentials.configuredPlaceholder");
    expect(wrapper.findAll("button").some((button) => button.text() === "common.remove")).toBe(false);
    expect(setSecret).not.toHaveBeenCalled();
  });

  it("writes a trimmed replacement when input is blurred and clears the field", async () => {
    const wrapper = mount(SecretPreferenceField, { props: { label: "API key", secretKey: "ai.key" } });
    await flushPromises();
    const input = wrapper.get("input");
    await input.setValue("  replacement  ");
    await input.trigger("blur");
    await flushPromises();
    expect(setSecret).toHaveBeenCalledWith("ai.key", "replacement");
    expect((wrapper.get("input").element as HTMLInputElement).value).toBe("");
  });

  it("ignores empty blur when already configured", async () => {
    isSecretConfigured.mockResolvedValue(true);
    const wrapper = mount(SecretPreferenceField, { props: { label: "API key", secretKey: "ai.key" } });
    await flushPromises();
    const input = wrapper.get("input");
    await input.setValue("");
    await input.trigger("blur");
    expect(setSecret).not.toHaveBeenCalled();
  });
});
