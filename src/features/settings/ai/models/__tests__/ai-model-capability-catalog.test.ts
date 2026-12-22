import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, reactive, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import { i18n } from "../../../../../foundation/i18n/instance";
import type { AiModelDefinition } from "../../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ModelKind } from "../../../../../shared/contracts/generated/ai/ModelKind";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import type { ProviderId } from "../../../../../shared/contracts/generated/ai/ProviderId";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import AiModelDefinitionEditor from "../presentation/AiModelDefinitionEditor.vue";
import { CATALOG_CHAT_SPEC, CATALOG_IMAGE_SPEC } from "./support/model-specs";

const ALL_KINDS: readonly ModelKind[] = ["chat", "image", "video"];
const catalog = {
  spec: shallowRef<ModelSpec | undefined>(undefined),
};

vi.mock("../../../../../foundation/ai/model-spec", () => ({
  modelSpecQueryOptions: (
    provider: MaybeRefOrGetter<ProviderId | undefined>,
    model: MaybeRefOrGetter<string | undefined>,
  ) => ({
    queryKey: computed(() => ["ai", "model-spec", toValue(provider), toValue(model)]),
    queryFn: async () => {
      if (!catalog.spec.value) throw new Error(`No spec arranged for ${toValue(model)}`);
      return catalog.spec.value;
    },
    enabled: computed(() => Boolean(toValue(provider) && toValue(model))),
    retry: false,
    staleTime: Infinity,
  }),
}));

function renderEditor(definition: AiModelDefinition, defaultPurposes: readonly RoutingPurpose[] = []) {
  const draft = reactive<AiModelDefinition>(definition);
  const wrapper = mount(AiModelDefinitionEditor, {
    props: {
      modelValue: draft,
      provider: "openai",
      allowedKinds: ALL_KINDS,
      defaultPurposes,
    },
    global: {
      plugins: [i18n, [VueQueryPlugin, { queryClient: new QueryClient() }]],
      stubs: { AiModelIdentifierField: true },
    },
  });
  return { wrapper, draft };
}

describe("model kind & trait catalog inspection", () => {
  beforeEach(() => {
    catalog.spec.value = undefined;
  });

  it("clears chat traits automatically when switching to image or video kind", async () => {
    catalog.spec.value = CATALOG_IMAGE_SPEC;
    const { wrapper, draft } = renderEditor({
      id: "model-1",
      name: "Model",
      model: "gpt-image-2.6",
      kind: "chat",
      traits: ["tools", "vision"],
    });
    await flushPromises();

    await wrapper.get('[data-testid="model-kind-image"]').trigger("click");
    expect(draft.kind).toBe("image");
    expect(draft.traits).toEqual([]);
    wrapper.unmount();
  });

  it("warns when saved model kind disagrees with the catalog species", async () => {
    catalog.spec.value = CATALOG_IMAGE_SPEC;
    const { wrapper } = renderEditor({
      id: "model-1",
      name: "Image",
      model: "qwen-image-3.0",
      kind: "video",
      traits: [],
    });
    await flushPromises();

    expect(wrapper.get('[data-testid="capability-unsupported"]').text()).toContain(
      i18n.global.t("settings.ai.models.kinds.video"),
    );
    wrapper.unmount();
  });

  it("says which task default saving will release when removing a required trait", async () => {
    catalog.spec.value = CATALOG_CHAT_SPEC;
    const { wrapper } = renderEditor(
      {
        id: "model-1",
        name: "Chat",
        model: "gpt-5",
        kind: "chat",
        traits: ["tools", "vision"],
      },
      ["agent"],
    );
    await flushPromises();

    await wrapper.get('[data-testid="model-trait-tools"]').trigger("click");

    expect(wrapper.get('[data-testid="capability-releases-defaults"]').text()).toContain(
      i18n.global.t("settings.routing.routes.agent.label"),
    );
    wrapper.unmount();
  });
});
