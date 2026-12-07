import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, reactive, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import { i18n } from "../../../../../foundation/i18n/instance";
import type { AiModelDefinition } from "../../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ExecutionCapability } from "../../../../../shared/contracts/generated/ai/ExecutionCapability";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import type { ProviderKind } from "../../../../../shared/contracts/generated/ai/ProviderKind";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import AiModelDefinitionEditor from "../presentation/AiModelDefinitionEditor.vue";
import { CATALOG_MEDIA_SPEC } from "./support/model-specs";

const ALL_CAPABILITIES: readonly ExecutionCapability[] = [
  "text-generation",
  "vision-understanding",
  "image-generation",
  "video-generation",
];
const catalog = {
  spec: shallowRef<ModelSpec | undefined>(undefined),
};

vi.mock("../../../../../foundation/ai/model-spec", () => ({
  modelSpecQueryOptions: (
    provider: MaybeRefOrGetter<ProviderKind | undefined>,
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
      allowedCapabilities: ALL_CAPABILITIES,
      defaultPurposes,
    },
    global: {
      plugins: [i18n, [VueQueryPlugin, { queryClient: new QueryClient() }]],
      stubs: { AiModelIdentifierField: true },
    },
  });
  return { wrapper, draft };
}

function saved(capabilities: ExecutionCapability[]): AiModelDefinition {
  return { id: "model-1", name: "Image", model: "", capabilities, builtinAgent: false };
}

function resolve(modelIdentifier: string, draft: AiModelDefinition, spec: ModelSpec) {
  catalog.spec.value = spec;
  draft.model = modelIdentifier;
}

describe("model capability catalog limits", () => {
  beforeEach(() => {
    catalog.spec.value = undefined;
  });

  it("does not let a capability the catalog does not publish be added", async () => {
    const { wrapper, draft } = renderEditor(saved([]));
    resolve("qwen-image-3.0-pro", draft, {
      ...CATALOG_MEDIA_SPEC,
      capabilities: ["image-generation"],
    });
    await flushPromises();

    expect(draft.capabilities).toEqual(["image-generation"]);
    const video = wrapper.get('[data-testid="capability-video-generation"]');
    expect((video.element as HTMLButtonElement).disabled).toBe(true);
    await video.trigger("click");
    expect(draft.capabilities).toEqual(["image-generation"]);
    wrapper.unmount();
  });

  it("lets a saved capability the catalog does not list be removed", async () => {
    const definition = saved([
      "text-generation",
      "vision-understanding",
      "image-generation",
      "video-generation",
    ]);
    const { wrapper, draft } = renderEditor(definition);
    resolve("qwen-image-3.0-pro", draft, {
      ...CATALOG_MEDIA_SPEC,
      capabilities: ["image-generation"],
    });
    await flushPromises();

    expect(wrapper.get('[data-testid="capability-unsupported"]').text()).toContain(
      i18n.global.t("settings.ai.models.capabilities.video"),
    );
    await wrapper.get('[data-testid="capability-video-generation"]').trigger("click");

    expect(draft.capabilities).toEqual(["text-generation", "vision-understanding", "image-generation"]);
    wrapper.unmount();
  });

  it("says which task default saving will release", async () => {
    const { wrapper, draft } = renderEditor(saved(["text-generation", "image-generation"]), [
      "image-generation",
    ]);
    resolve("qwen-image-3.0-pro", draft, {
      ...CATALOG_MEDIA_SPEC,
      capabilities: ["text-generation", "image-generation"],
    });
    await flushPromises();

    await wrapper.get('[data-testid="capability-image-generation"]').trigger("click");

    expect(wrapper.get('[data-testid="capability-releases-defaults"]').text()).toContain(
      i18n.global.t("settings.routing.routes.imageGeneration.label"),
    );
    wrapper.unmount();
  });
});
