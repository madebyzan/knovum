import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import { i18n } from "../../../../../foundation/i18n/instance";
import type { ExecutionCapability } from "../../../../../shared/contracts/generated/ai/ExecutionCapability";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import SettingsLoadFailure from "../../../presentation/SettingsLoadFailure.vue";
import AiModelSpecInspection from "../presentation/AiModelSpecInspection.vue";
import { CATALOG_MEDIA_SPEC, PROTOCOL_TEXT_SPEC } from "./support/model-specs";

function message(key: string, named?: Record<string, unknown>) {
  return named ? i18n.global.t(key, named) : i18n.global.t(key);
}

function render(props: {
  spec?: ModelSpec;
  pending?: boolean;
  failure?: Error;
  capabilities?: readonly ExecutionCapability[];
}) {
  return mount(AiModelSpecInspection, {
    props: {
      pending: false,
      capabilities: ["text-generation", "vision-understanding", "image-generation", "video-generation"],
      ...props,
    },
    global: { plugins: [i18n] },
  });
}

describe("model spec inspection", () => {
  it("stays out of the way until something about the model is known", () => {
    const wrapper = render({});
    expect(wrapper.find("section").exists()).toBe(false);
    wrapper.unmount();
  });

  it("shows the shared pending affordance while the spec loads", () => {
    const wrapper = render({ pending: true });
    expect(wrapper.find('[role="status"]').exists()).toBe(true);
    expect(wrapper.findComponent(SettingsLoadFailure).exists()).toBe(false);
    wrapper.unmount();
  });

  it("falls back to the shared load-failure surface without a reset action", async () => {
    const wrapper = render({ failure: new Error("catalog unreachable") });
    const failure = wrapper.findComponent(SettingsLoadFailure);
    expect(failure.exists()).toBe(true);
    expect(failure.props("message")).toContain("catalog unreachable");
    expect(failure.props("canReset")).toBe(false);

    failure.vm.$emit("retry");
    expect(wrapper.emitted("retry")).toHaveLength(1);
    wrapper.unmount();
  });

  it("keeps the collapsed row to its title instead of repeating the capabilities", () => {
    const wrapper = render({ spec: CATALOG_MEDIA_SPEC });
    const toggle = wrapper.get('[data-testid="model-spec-toggle"]');

    expect(toggle.text()).toBe(message("settings.ai.models.spec.title"));
    wrapper.unmount();
  });

  it("keeps the limits behind a disclosure", async () => {
    const wrapper = render({ spec: CATALOG_MEDIA_SPEC });
    expect(wrapper.find('[data-testid="model-spec-detail"]').exists()).toBe(false);

    await wrapper.get('[data-testid="model-spec-toggle"]').trigger("click");

    const references = wrapper.get('[data-testid="model-spec-references-image"]');
    expect(references.text()).toContain(message("settings.ai.models.spec.references.label"));
    expect(references.text()).toContain(message("settings.ai.models.spec.references.count", { count: 3 }));
    expect(references.text()).toContain(message("settings.ai.models.spec.perImageSize", { size: "10 MiB" }));
    const frames = wrapper.get('[data-testid="model-spec-frames-image"]');
    expect(frames.text()).toContain(message("settings.ai.models.spec.frames"));
    expect(frames.text()).toContain("1:1");
    expect(frames.text()).not.toContain("文生图");
    expect(wrapper.text()).not.toContain("10485760");
    wrapper.unmount();
  });

  it("renders video durations in seconds and the reference budget in mebibytes", async () => {
    const wrapper = render({ spec: CATALOG_MEDIA_SPEC });
    await wrapper.get('[data-testid="model-spec-toggle"]').trigger("click");

    const durations = wrapper.get('[data-testid="model-spec-durations"]');
    expect(durations.text()).toContain(message("settings.ai.models.spec.durations.seconds", { seconds: 5 }));
    expect(durations.text()).toContain(message("settings.ai.models.spec.durations.seconds", { seconds: 10 }));
    const references = wrapper.get('[data-testid="model-spec-references-video"]');
    expect(references.text()).toContain(message("settings.ai.models.spec.references.count", { count: 1 }));
    expect(references.text()).toContain(message("settings.ai.models.spec.perImageSize", { size: "8.0 MiB" }));
    expect(wrapper.text()).not.toContain("8388608");
    expect(wrapper.get('[data-testid="model-spec-frames-video"]').text()).toContain("16:9");
    wrapper.unmount();
  });

  it("states a reference budget both modalities share only once", async () => {
    const video = CATALOG_MEDIA_SPEC.video;
    if (!video) throw new Error("fixture is missing its video spec");
    const shared: ModelSpec = {
      ...CATALOG_MEDIA_SPEC,
      video: { ...video, maxReferenceImages: 3, maxBytesPerImage: 10 * 1024 * 1024 },
    };
    const wrapper = render({ spec: shared });
    await wrapper.get('[data-testid="model-spec-toggle"]').trigger("click");

    expect(wrapper.findAll('[data-testid^="model-spec-references"]')).toHaveLength(1);
    expect(wrapper.find('[data-testid="model-spec-references-image"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="model-spec-references"]').text()).toContain(
      message("settings.ai.models.spec.references.count", { count: 3 }),
    );
    wrapper.unmount();
  });

  it("lists only the modalities the model publishes", async () => {
    const wrapper = render({ spec: { ...CATALOG_MEDIA_SPEC, video: null } });
    await wrapper.get('[data-testid="model-spec-toggle"]').trigger("click");

    expect(wrapper.find('[data-testid="model-spec-references-image"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="model-spec-references-video"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="model-spec-frames-video"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="model-spec-durations"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("stays hidden for a model with no media contract to show", () => {
    const wrapper = render({ spec: PROTOCOL_TEXT_SPEC });
    expect(wrapper.find("section").exists()).toBe(false);
    wrapper.unmount();
  });

  it("shows no generation limits for a model that only reads", () => {
    const wrapper = render({
      spec: CATALOG_MEDIA_SPEC,
      capabilities: ["text-generation", "vision-understanding"],
    });
    expect(wrapper.find("section").exists()).toBe(false);
    wrapper.unmount();
  });
});
