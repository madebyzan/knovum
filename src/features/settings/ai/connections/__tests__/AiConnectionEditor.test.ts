import { flushPromises, shallowMount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type * as CloudAccountIpc from "../../../../../foundation/cloud-account/cloud-account-ipc";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiInput from "../../../../../shared/ui/UiInput.vue";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";
import AiConnectionCredentialField from "../presentation/AiConnectionCredentialField.vue";
import AiConnectionEditor from "../presentation/AiConnectionEditor.vue";
import AiConnectionEndpointPresets from "../presentation/AiConnectionEndpointPresets.vue";

vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key, n: (value: number) => String(value) }),
}));
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn<() => void>() }) }));
vi.mock("../../../../../foundation/cloud-account/cloud-account-ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof CloudAccountIpc>();
  return {
    ...actual,
    fetchCloudAccountSnapshot: vi.fn<() => Promise<unknown>>().mockResolvedValue({
      signedIn: false,
      currentDeviceId: null,
      webAccountUrl: "https://knovum.app/account",
      webSupportUrl: "https://knovum.app/support",
      user: null,
      entitlements: null,
      devices: [],
      flags: {
        subscriptionsEnabled: false,
        managedAiEnabled: false,
        redemptionsEnabled: false,
        referralsEnabled: false,
      },
    }),
    listenCloudAccountChanged: vi.fn<() => Promise<() => void>>().mockResolvedValue(() => undefined),
  };
});

beforeEach(() => {
  setActivePinia(createPinia());
});

const providers: ProviderDescriptor[] = [
  {
    id: "openai",
    displayName: "OpenAI",
    logoUrl: null,
    logoMonochrome: true,
    defaultBaseUrl: "https://api.openai.com/v1",
    endpointPresets: [],
    supportedModelKinds: ["text"],
    textProtocol: "openai_responses",
    isLocal: false,
    isManaged: false,
    supportsModelListing: true,
  },
  {
    id: "anthropic",
    displayName: "Anthropic",
    logoUrl: null,
    logoMonochrome: true,
    defaultBaseUrl: "https://api.anthropic.com",
    endpointPresets: [
      { id: "standard", label: "Standard", baseUrl: "https://api.anthropic.com/" },
      { id: "plan", label: "Plan", baseUrl: "https://plan.anthropic.com/" },
    ],
    supportedModelKinds: ["text"],
    textProtocol: "anthropic",
    isLocal: false,
    isManaged: false,
    supportsModelListing: true,
  },
  {
    id: "knovum_cloud",
    displayName: "Knovum Cloud",
    logoUrl: null,
    logoMonochrome: false,
    defaultBaseUrl: "https://api.knovum.app/v1/ai",
    endpointPresets: [],
    supportedModelKinds: ["text", "image", "video"],
    textProtocol: "openai_chat",
    isLocal: false,
    isManaged: true,
    supportsModelListing: true,
  },
];
const connection: AiConnectionSettings = {
  id: "primary",
  name: "Primary",
  provider: "openai",
  baseUrl: providers[0]!.defaultBaseUrl,
  enabled: true,
  models: [{ id: "text", name: "Text", model: "example", kind: "text", traits: [] }],
};
function open(existing = true) {
  return shallowMount(AiConnectionEditor, {
    props: { open: true, providers, busy: false, ...(existing ? { connection } : {}) },
    global: { stubs: { UiDialog: { template: "<div><slot /><slot name='footer' /></div>" } } },
  });
}
function dirty(wrapper: ReturnType<typeof open>) {
  return wrapper.emitted("dirty")!.at(-1)![0];
}

describe("AI connection editor", () => {
  it("ignores whitespace-only edits and tracks changes to connection fields", async () => {
    const wrapper = open();
    const [name, url] = wrapper.findAllComponents(UiInput);
    name!.vm.$emit("update:modelValue", "  Primary  ");
    url!.vm.$emit("update:modelValue", `  ${connection.baseUrl}  `);
    await flushPromises();
    expect(dirty(wrapper)).toBe(false);
    name!.vm.$emit("update:modelValue", "Updated");
    await flushPromises();
    expect(dirty(wrapper)).toBe(true);
    await wrapper.findAllComponents(UiButton).at(-1)!.trigger("click");
    expect(wrapper.emitted("save")![0]![0]).toEqual({
      connection: { ...connection, name: "Updated" },
      secret: undefined,
    });
    expect(connection.name).toBe("Primary");
    wrapper.unmount();
  });

  it("tracks credential removal, cancellation and a trimmed replacement independently", async () => {
    const wrapper = open();
    const credential = wrapper.findComponent(AiConnectionCredentialField);
    credential.vm.$emit("update:modelValue", null);
    await flushPromises();
    expect(dirty(wrapper)).toBe(true);
    credential.vm.$emit("update:modelValue", undefined);
    await flushPromises();
    expect(dirty(wrapper)).toBe(false);
    credential.vm.$emit("update:modelValue", "  replacement  ");
    await flushPromises();
    await wrapper.findAllComponents(UiButton).at(-1)!.trigger("click");
    expect(wrapper.emitted("save")![0]![0]).toEqual({ connection, secret: "replacement" });
    wrapper.unmount();
  });

  it("tracks a new connection's provider selection and uses its owned defaults", async () => {
    const wrapper = open(false);
    wrapper.findComponent(UiSelect).vm.$emit("update:modelValue", "anthropic");
    await flushPromises();
    expect(dirty(wrapper)).toBe(true);
    await wrapper.findAllComponents(UiButton).at(-1)!.trigger("click");
    expect(wrapper.emitted("save")![0]![0]).toMatchObject({
      connection: { name: "Anthropic", provider: "anthropic", baseUrl: providers[1]!.defaultBaseUrl },
    });
    wrapper.unmount();
  });

  it("updates the base URL when choosing an endpoint preset", async () => {
    const wrapper = open(false);
    wrapper.findComponent(UiSelect).vm.$emit("update:modelValue", "anthropic");
    await flushPromises();
    wrapper.findComponent(AiConnectionEndpointPresets).vm.$emit("select", "https://plan.anthropic.com/");
    await flushPromises();
    await wrapper.findAllComponents(UiButton).at(-1)!.trigger("click");
    expect(wrapper.emitted("save")![0]![0]).toMatchObject({
      connection: { name: "Anthropic", provider: "anthropic", baseUrl: "https://plan.anthropic.com/" },
    });
    wrapper.unmount();
  });

  it("rejects URL credentials without emitting them", async () => {
    const wrapper = open();
    const url = wrapper.findAllComponents(UiInput)[1]!;
    url.vm.$emit("update:modelValue", "https://user:secret@models.example.test/v1");
    await flushPromises();
    await wrapper.findAllComponents(UiButton).at(-1)!.trigger("click");

    expect(wrapper.emitted("save")).toBeUndefined();
    expect(wrapper.text()).toContain("settings.ai.connections.invalidBaseUrl");
    expect(wrapper.text()).not.toContain("secret");
    wrapper.unmount();
  });

  it("hides API key input and shows managed account notice for Knovum Cloud", async () => {
    const wrapper = open(false);
    wrapper.findComponent(UiSelect).vm.$emit("update:modelValue", "knovum_cloud");
    await flushPromises();
    expect(wrapper.findComponent(AiConnectionCredentialField).exists()).toBe(false);
    expect(wrapper.find("[data-testid='managed-cloud-auth-notice']").exists()).toBe(true);
    await wrapper.findAllComponents(UiButton).at(-1)!.trigger("click");
    expect(wrapper.emitted("save")![0]![0]).toMatchObject({
      connection: {
        name: "Knovum Cloud",
        provider: "knovum_cloud",
        baseUrl: "https://api.knovum.app/v1/ai",
      },
      secret: undefined,
    });
    wrapper.unmount();
  });
});
