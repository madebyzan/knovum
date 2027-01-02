import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { cloneDeep } from "es-toolkit";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";

import { DEFAULT_AI_MODEL_SETTINGS } from "../../../../../foundation/ai/schema/model-settings";
import type { TaskTarget } from "../../../../../shared/contracts/generated/ai/TaskTarget";
import SpaceConversationTargetField from "../SpaceConversationTargetField.vue";

const mocks = vi.hoisted(() => ({
  toastError: vi.fn<(msg: string) => void>(),
}));

const aiStore = reactive({
  settings: structuredClone(DEFAULT_AI_MODEL_SETTINGS),
  ready: true,
  loadError: undefined as Error | undefined,
  ensureLoaded: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  commit: vi.fn<(mutator: (draft: typeof DEFAULT_AI_MODEL_SETTINGS) => void) => Promise<void>>(),
});

vi.mock("../../../../../foundation/ai/ai-settings-store", () => ({ useAiSettingsStore: () => aiStore }));
vi.mock("../../../../../foundation/ai/use-execution-catalog-query", () => ({
  useExecutionCatalogQuery: () => ({ data: ref({ agents: [] }), error: ref(undefined) }),
}));
vi.mock("../../../../../shared/ui/toast", () => ({
  toast: { error: mocks.toastError },
}));
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref("en") }) }));

function mountField(props: Record<string, unknown>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return mount(SpaceConversationTargetField, {
    props,
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: {
        UiDropdownMenu: { template: '<div><slot name="trigger" /><slot /></div>' },
        UiDropdownMenuItem: {
          emits: ["select"],
          template: '<button type="button" @click="$emit(\'select\')"><slot /></button>',
        },
        DropdownMenuRadioGroup: { template: "<div><slot /></div>" },
        DropdownMenuGroup: { template: "<div><slot /></div>" },
        DropdownMenuLabel: { template: "<div><slot /></div>" },
        DropdownMenuRadioItem: {
          emits: ["select"],
          template: '<button type="button" role="menuitemradio" @click="$emit(\'select\')"><slot /></button>',
        },
        DropdownMenuItemIndicator: { template: "<span />" },
      },
    },
  });
}

describe("SpaceConversationTargetField", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    aiStore.settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
    aiStore.settings.connections = [
      {
        id: "openai",
        name: "OpenAI",
        provider: "openai",
        baseUrl: "https://api.openai.com/v1",
        enabled: true,
        models: [
          { id: "m1", name: "M1", model: "gpt-5", kind: "text", traits: ["tools"] },
          { id: "m2", name: "M2", model: "gpt-4.1", kind: "text", traits: ["tools"] },
        ],
      },
    ];
    aiStore.settings.defaults.agent = { type: "model", connectionId: "openai", modelId: "m1" };
    aiStore.commit.mockImplementation(async (mutator) => {
      const next = cloneDeep(aiStore.settings);
      mutator(next);
      aiStore.settings = next;
    });
  });

  it("clears target when effectiveTarget becomes undefined after deleting the active model", async () => {
    const modelUpdates: Array<TaskTarget | undefined> = [];
    const wrapper = mountField({
      modelValue: undefined,
      "onUpdate:modelValue": (value: TaskTarget | undefined) => modelUpdates.push(value),
    });
    await flushPromises();
    expect(modelUpdates.at(-1)).toEqual({ type: "model", connectionId: "openai", modelId: "m1" });

    aiStore.settings.connections = [];
    aiStore.settings.defaults.agent = null;
    await flushPromises();

    expect(modelUpdates.at(-1)).toBeUndefined();
    wrapper.unmount();
  });

  it("persists the selected model directly as the global default agent target", async () => {
    const modelUpdates: Array<TaskTarget | undefined> = [];
    const wrapper = mountField({
      modelValue: { type: "model", connectionId: "openai", modelId: "m1" },
      "onUpdate:modelValue": (value: TaskTarget | undefined) => modelUpdates.push(value),
    });
    await flushPromises();

    const m2Button = wrapper.findAll('[role="menuitemradio"]').find((btn) => btn.text().includes("M2"));
    expect(m2Button?.exists()).toBe(true);
    await m2Button!.trigger("click");
    await flushPromises();

    expect(aiStore.settings.defaults.agent).toEqual({
      type: "model",
      connectionId: "openai",
      modelId: "m2",
    });
    expect(modelUpdates.at(-1)).toEqual({ type: "model", connectionId: "openai", modelId: "m2" });
    wrapper.unmount();
  });

  it("restores the previous target and shows an error toast if saving fails", async () => {
    aiStore.commit.mockRejectedValueOnce(new Error("disk full"));
    const modelUpdates: Array<TaskTarget | undefined> = [];
    const wrapper = mountField({
      modelValue: { type: "model", connectionId: "openai", modelId: "m1" },
      "onUpdate:modelValue": (value: TaskTarget | undefined) => modelUpdates.push(value),
    });
    await flushPromises();

    const m2Button = wrapper.findAll('[role="menuitemradio"]').find((btn) => btn.text().includes("M2"));
    await m2Button!.trigger("click");
    await flushPromises();

    expect(modelUpdates.at(-1)).toEqual({ type: "model", connectionId: "openai", modelId: "m1" });
    expect(mocks.toastError).toHaveBeenCalledWith("disk full");
    wrapper.unmount();
  });
});
