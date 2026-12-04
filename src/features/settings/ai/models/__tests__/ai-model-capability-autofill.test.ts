import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, reactive, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import { i18n } from "../../../../../foundation/i18n/instance";
import type { AiModelDefinition } from "../../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ExecutionCapability } from "../../../../../shared/contracts/generated/ai/ExecutionCapability";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import type { ProviderKind } from "../../../../../shared/contracts/generated/ai/ProviderKind";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiInput from "../../../../../shared/ui/UiInput.vue";
import SettingsLoadFailure from "../../../presentation/SettingsLoadFailure.vue";
import AiModelDefinitionEditor from "../presentation/AiModelDefinitionEditor.vue";
import AiModelEditor from "../presentation/AiModelEditor.vue";
import { CATALOG_MEDIA_SPEC, PROTOCOL_MEDIA_SPEC } from "./support/model-specs";

const ALL_CAPABILITIES: readonly ExecutionCapability[] = [
  "text-generation",
  "vision-understanding",
  "image-generation",
  "video-generation",
];
const IDENTIFIER_STUB = {
  props: { modelValue: { type: String, required: true } },
  emits: ["update:modelValue"],
  template:
    '<input data-testid="identifier" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
};
/** What the catalog answers with, so a test owns the spec instead of the IPC boundary. */
const catalog = {
  spec: shallowRef<ModelSpec | undefined>(undefined),
  failure: shallowRef<Error | undefined>(undefined),
  gate: shallowRef<Promise<void> | undefined>(undefined),
};

vi.mock("../../../../../foundation/ai/model-spec", () => ({
  modelSpecQueryOptions: (
    provider: MaybeRefOrGetter<ProviderKind | undefined>,
    model: MaybeRefOrGetter<string | undefined>,
  ) => ({
    queryKey: computed(() => ["ai", "model-spec", toValue(provider), toValue(model)]),
    queryFn: async () => {
      await catalog.gate.value;
      if (catalog.failure.value) throw catalog.failure.value;
      if (!catalog.spec.value) throw new Error(`No spec arranged for ${toValue(model)}`);
      return catalog.spec.value;
    },
    enabled: computed(() => Boolean(toValue(provider) && toValue(model))),
    retry: false,
    staleTime: Infinity,
  }),
}));

function newDraft(): AiModelDefinition {
  return { id: "model-1", name: "", model: "", capabilities: [], builtinAgent: false };
}

function renderDefinitionEditor(
  allowedCapabilities: readonly ExecutionCapability[] = ALL_CAPABILITIES,
  definition = newDraft(),
) {
  const draft = reactive<AiModelDefinition>(definition);
  const wrapper = mount(AiModelDefinitionEditor, {
    props: { modelValue: draft, provider: "openai", allowedCapabilities },
    global: {
      plugins: [i18n, [VueQueryPlugin, { queryClient: new QueryClient() }]],
      stubs: { AiModelIdentifierField: true },
    },
  });
  return { wrapper, draft };
}

async function resolveAs(identifier: string, draft: AiModelDefinition, spec: ModelSpec) {
  catalog.spec.value = spec;
  draft.model = identifier;
  await flushPromises();
}

describe("model capability prefill", () => {
  beforeEach(() => {
    catalog.spec.value = undefined;
    catalog.failure.value = undefined;
    catalog.gate.value = undefined;
  });

  it("fills an untouched draft from a catalogued spec, narrowed to the provider's capabilities", async () => {
    const { wrapper, draft } = renderDefinitionEditor(["text-generation", "image-generation"]);
    await resolveAs("gpt-image-1.5", draft, CATALOG_MEDIA_SPEC);

    expect(draft.capabilities).toEqual(["text-generation", "image-generation"]);
    wrapper.unmount();
  });

  it("leaves a draft alone once a capability has been toggled by hand", async () => {
    const { wrapper, draft } = renderDefinitionEditor();
    await wrapper.get('[data-testid="capability-text-generation"]').trigger("click");
    expect(draft.capabilities).toEqual(["text-generation"]);

    await resolveAs("gpt-image-1.5", draft, CATALOG_MEDIA_SPEC);

    expect(draft.capabilities).toEqual(["text-generation"]);
    wrapper.unmount();
  });

  it("stops refilling when the person changes what the catalog filled", async () => {
    const { wrapper, draft } = renderDefinitionEditor();
    await resolveAs("gpt-image-1.5", draft, CATALOG_MEDIA_SPEC);
    expect(draft.capabilities).toEqual(["text-generation", "vision-understanding", "image-generation"]);

    await wrapper.get('[data-testid="capability-image-generation"]').trigger("click");
    await resolveAs("kling-v1", draft, { ...CATALOG_MEDIA_SPEC, capabilities: ["video-generation"] });

    expect(draft.capabilities).toEqual(["text-generation", "vision-understanding"]);
    wrapper.unmount();
  });

  it("does not fill from an uncatalogued model before a capability is chosen", async () => {
    const { wrapper, draft } = renderDefinitionEditor();
    await resolveAs("acme-custom-chat", draft, PROTOCOL_MEDIA_SPEC);

    expect(draft.capabilities).toEqual([]);
    expect(wrapper.find('[data-testid="model-spec-toggle"]').exists()).toBe(false);

    await wrapper.get('[data-testid="capability-image-generation"]').trigger("click");
    expect(wrapper.find('[data-testid="model-spec-toggle"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it("shows the shared pending affordance while the spec is looked up", async () => {
    const { wrapper, draft } = renderDefinitionEditor();
    catalog.gate.value = new Promise<void>(() => {});
    catalog.spec.value = CATALOG_MEDIA_SPEC;
    draft.model = "gpt-image-1.5";
    await flushPromises();

    expect(wrapper.find('[role="status"]').exists()).toBe(true);
    expect(wrapper.findComponent(SettingsLoadFailure).exists()).toBe(false);
    expect(draft.capabilities).toEqual([]);
    wrapper.unmount();
  });

  it("still saves the model when the spec lookup fails", async () => {
    catalog.failure.value = new Error("catalog unreachable");
    const wrapper = mount(AiModelEditor, {
      props: {
        open: true,
        provider: "openai",
        connectionName: "Primary",
        builtinAgentSupported: false,
        allowedCapabilities: ["text-generation", "image-generation"],
        busy: false,
      },
      global: {
        plugins: [i18n, [VueQueryPlugin, { queryClient: new QueryClient() }]],
        stubs: {
          UiDialog: { template: "<div><slot /><slot name='footer' /></div>" },
          AiModelIdentifierField: IDENTIFIER_STUB,
        },
      },
    });

    await wrapper.findComponent(UiInput).setValue("Text model");
    await wrapper.get('[data-testid="identifier"]').setValue("gpt-image-1.5");
    await flushPromises();
    expect(wrapper.findComponent(SettingsLoadFailure).exists()).toBe(true);

    await wrapper.get('[data-testid="capability-text-generation"]').trigger("click");
    await wrapper.findAllComponents(UiButton).at(-1)!.trigger("click");

    expect(wrapper.emitted("save")?.[0]?.[0]).toMatchObject({
      name: "Text model",
      model: "gpt-image-1.5",
      capabilities: ["text-generation"],
    });
    wrapper.unmount();
  });
});
