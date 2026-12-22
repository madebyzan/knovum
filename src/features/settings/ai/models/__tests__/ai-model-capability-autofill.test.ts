import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, reactive, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import { i18n } from "../../../../../foundation/i18n/instance";
import type { AiModelDefinition } from "../../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ModelKind } from "../../../../../shared/contracts/generated/ai/ModelKind";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import type { ProviderId } from "../../../../../shared/contracts/generated/ai/ProviderId";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiInput from "../../../../../shared/ui/UiInput.vue";
import SettingsLoadFailure from "../../../presentation/SettingsLoadFailure.vue";
import AiModelDefinitionEditor from "../presentation/AiModelDefinitionEditor.vue";
import AiModelEditor from "../presentation/AiModelEditor.vue";
import { CATALOG_IMAGE_SPEC, CATALOG_VIDEO_SPEC, PROTOCOL_MEDIA_SPEC } from "./support/model-specs";

const ALL_KINDS: readonly ModelKind[] = ["chat", "image", "video"];
const IDENTIFIER_STUB = {
  props: { modelValue: { type: String, required: true } },
  emits: ["update:modelValue"],
  template:
    '<input data-testid="identifier" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
};
const catalog = {
  spec: shallowRef<ModelSpec | undefined>(undefined),
  failure: shallowRef<Error | undefined>(undefined),
  gate: shallowRef<Promise<void> | undefined>(undefined),
};

vi.mock("../../../../../foundation/ai/model-spec", () => ({
  modelSpecQueryOptions: (
    provider: MaybeRefOrGetter<ProviderId | undefined>,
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
  return { id: "model-1", name: "", model: "", kind: "chat", traits: ["tools"] };
}

function renderDefinitionEditor(allowedKinds: readonly ModelKind[] = ALL_KINDS, definition = newDraft()) {
  const draft = reactive<AiModelDefinition>(definition);
  const wrapper = mount(AiModelDefinitionEditor, {
    props: { modelValue: draft, provider: "openai", allowedKinds },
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

describe("model species & trait prefill", () => {
  beforeEach(() => {
    catalog.spec.value = undefined;
    catalog.failure.value = undefined;
    catalog.gate.value = undefined;
  });

  it("fills an untouched draft from a catalogued spec", async () => {
    const { wrapper, draft } = renderDefinitionEditor(["chat", "image"]);
    await resolveAs("gpt-image-2.6", draft, CATALOG_IMAGE_SPEC);

    expect(draft.kind).toBe("image");
    expect(draft.traits).toEqual([]);
    wrapper.unmount();
  });

  it("leaves a draft alone once kind has been selected by hand", async () => {
    const { wrapper, draft } = renderDefinitionEditor();
    await wrapper.get('[data-testid="model-kind-video"]').trigger("click");
    expect(draft.kind).toBe("video");

    await resolveAs("gpt-image-2.6", draft, CATALOG_IMAGE_SPEC);

    expect(draft.kind).toBe("video");
    wrapper.unmount();
  });

  it("stops refilling when the person overrides what the catalog filled", async () => {
    const { wrapper, draft } = renderDefinitionEditor();
    await resolveAs("gpt-image-2.6", draft, CATALOG_IMAGE_SPEC);
    expect(draft.kind).toBe("image");

    await wrapper.get('[data-testid="model-kind-chat"]').trigger("click");
    await resolveAs("kling-v2", draft, CATALOG_VIDEO_SPEC);

    expect(draft.kind).toBe("chat");
    wrapper.unmount();
  });

  it("does not overwrite an uncatalogued model from protocol fallback", async () => {
    const { wrapper, draft } = renderDefinitionEditor();
    await resolveAs("acme-custom-chat", draft, PROTOCOL_MEDIA_SPEC);

    expect(draft.kind).toBe("chat");
    expect(wrapper.find('[data-testid="model-spec-toggle"]').exists()).toBe(false);

    await wrapper.get('[data-testid="model-kind-image"]').trigger("click");
    expect(wrapper.find('[data-testid="model-spec-toggle"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it("shows the shared pending affordance while the spec is looked up", async () => {
    const { wrapper, draft } = renderDefinitionEditor();
    catalog.gate.value = new Promise<void>(() => {});
    catalog.spec.value = CATALOG_IMAGE_SPEC;
    draft.model = "gpt-image-2.6";
    await flushPromises();

    expect(wrapper.find('[role="status"]').exists()).toBe(true);
    expect(wrapper.findComponent(SettingsLoadFailure).exists()).toBe(false);
    wrapper.unmount();
  });

  it("still saves the model when the spec lookup fails", async () => {
    catalog.failure.value = new Error("catalog unreachable");
    const wrapper = mount(AiModelEditor, {
      props: {
        open: true,
        provider: "openai",
        connectionName: "Primary",
        allowedKinds: ["chat", "image"],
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
    await wrapper.get('[data-testid="identifier"]').setValue("custom-chat");
    await flushPromises();
    expect(wrapper.findComponent(SettingsLoadFailure).exists()).toBe(true);

    await wrapper.findAllComponents(UiButton).at(-1)!.trigger("click");

    expect(wrapper.emitted("save")?.[0]?.[0]).toMatchObject({
      name: "Text model",
      model: "custom-chat",
      kind: "chat",
      traits: ["tools"],
    });
    wrapper.unmount();
  });
});
