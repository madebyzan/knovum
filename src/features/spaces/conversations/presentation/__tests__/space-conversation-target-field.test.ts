import { flushPromises, mount } from "@vue/test-utils";
import { cloneDeep } from "es-toolkit";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";

import { useAiScopeStore } from "../../../../../foundation/ai/ai-scope-store";
import { DEFAULT_AI_MODEL_SETTINGS } from "../../../../../foundation/ai/schema/model-settings";
import type { TaskTarget } from "../../../../../shared/contracts/generated/ai/TaskTarget";
import SpaceConversationTargetField from "../SpaceConversationTargetField.vue";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  toastSuccess: vi.fn<(msg: string) => void>(),
  toastError: vi.fn<(msg: string) => void>(),
}));

const aiStore = reactive({
  settings: structuredClone(DEFAULT_AI_MODEL_SETTINGS),
  ready: true,
  loadError: undefined as Error | undefined,
  ensureLoaded: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  commit: vi.fn<(mutator: (draft: typeof DEFAULT_AI_MODEL_SETTINGS) => void) => Promise<void>>(),
});

vi.mock("../../../../../foundation/ipc/invoke-command", () => ({ invokeCommand: mocks.invoke }));
vi.mock("../../../../../foundation/ai/ai-settings-store", () => ({ useAiSettingsStore: () => aiStore }));
vi.mock("../../../../../foundation/ai/use-execution-catalog-query", () => ({
  useExecutionCatalogQuery: () => ({ data: ref({ agents: [] }), error: ref(undefined) }),
}));
vi.mock("vue-sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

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
          { id: "m1", name: "M1", model: "gpt-5", kind: "chat", traits: ["tools"] },
          { id: "m2", name: "M2", model: "gpt-4.1", kind: "chat", traits: ["tools"] },
        ],
      },
    ];
    aiStore.settings.defaults.agent = { type: "model", connectionId: "openai", modelId: "m1" };
    aiStore.commit.mockImplementation(async (mutator) => {
      const next = cloneDeep(aiStore.settings);
      mutator(next);
      aiStore.settings = next;
    });
    mocks.invoke.mockImplementation(async (cmd, args) => {
      if (cmd === "plugin:spaces|save_space_ai_policy") return args?.policy;
      return { spaceId: args?.spaceId, privacyTier: "standard", purposeTargets: {} };
    });
  });

  it("clears target when effectiveTarget becomes undefined after deleting the active model", async () => {
    const modelUpdates: Array<TaskTarget | undefined> = [];
    const wrapper = mount(SpaceConversationTargetField, {
      props: {
        spaceId: "space-1",
        sessionId: "session-1",
        modelValue: undefined,
        "onUpdate:modelValue": (value: TaskTarget | undefined) => modelUpdates.push(value),
      },
      global: {
        stubs: {
          UiDropdownMenu: { template: '<div><slot name="trigger" /><slot /></div>' },
          UiDropdownMenuItem: {
            emits: ["select"],
            template: '<button type="button" @click="$emit(\'select\')"><slot /></button>',
          },
          DropdownMenuRadioGroup: { template: "<div><slot /></div>" },
          DropdownMenuGroup: { template: "<div><slot /></div>" },
          DropdownMenuLabel: { template: "<div><slot /></div>" },
          DropdownMenuRadioItem: { template: "<div><slot /></div>" },
          DropdownMenuItemIndicator: { template: "<span />" },
        },
      },
    });
    await flushPromises();
    expect(modelUpdates.at(-1)).toEqual({ type: "model", connectionId: "openai", modelId: "m1" });

    // Remove the connection so effectiveTarget becomes undefined
    aiStore.settings.connections = [];
    aiStore.settings.defaults.agent = null;
    await flushPromises();

    expect(modelUpdates.at(-1)).toBeUndefined();
    wrapper.unmount();
  });

  it("clears the Space override when promoteToGlobal succeeds", async () => {
    const scope = useAiScopeStore();
    const spaceTarget: TaskTarget = { type: "model", connectionId: "openai", modelId: "m2" };
    await scope.setSpacePolicy("space-1", "agent", spaceTarget);

    const wrapper = mount(SpaceConversationTargetField, {
      props: {
        spaceId: "space-1",
        sessionId: "session-1",
        modelValue: spaceTarget,
        available: true,
      },
      global: {
        stubs: {
          UiDropdownMenu: { template: '<div><slot name="trigger" /><slot /></div>' },
          UiDropdownMenuItem: {
            emits: ["select"],
            template: '<button type="button" @click="$emit(\'select\')"><slot /></button>',
          },
          DropdownMenuRadioGroup: { template: "<div><slot /></div>" },
          DropdownMenuGroup: { template: "<div><slot /></div>" },
          DropdownMenuLabel: { template: "<div><slot /></div>" },
          DropdownMenuRadioItem: { template: "<div><slot /></div>" },
          DropdownMenuItemIndicator: { template: "<span />" },
        },
      },
    });
    await flushPromises();

    const promoteGlobalBtn = wrapper
      .findAll("button")
      .find((btn) => btn.text().includes("spaces.conversation.agents.promoteGlobal"));
    expect(promoteGlobalBtn?.exists()).toBe(true);
    await promoteGlobalBtn!.trigger("click");
    await flushPromises();

    expect(aiStore.settings.defaults.agent).toEqual(spaceTarget);
    expect(scope.getSpacePolicy("space-1", "agent")).toBeUndefined();
    expect(scope.resolveEffectiveTarget("agent", { spaceId: "space-1" })).toEqual({
      target: spaceTarget,
      origin: "global",
    });
    wrapper.unmount();
  });
});
