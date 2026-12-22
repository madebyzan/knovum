import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import { i18n } from "../../../../../foundation/i18n/instance";
import type { ModelKind } from "../../../../../shared/contracts/generated/ai/ModelKind";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ai/ModelSpec";
import SettingsLoadFailure from "../../../presentation/SettingsLoadFailure.vue";
import AiModelSpecInspection from "../presentation/AiModelSpecInspection.vue";
import { CATALOG_IMAGE_SPEC, CATALOG_VIDEO_SPEC, PROTOCOL_TEXT_SPEC } from "./support/model-specs";

function message(key: string, named?: Record<string, unknown>) {
  return named ? i18n.global.t(key, named) : i18n.global.t(key);
}

function render(props: { spec?: ModelSpec; pending?: boolean; failure?: Error; kind?: ModelKind }) {
  return mount(AiModelSpecInspection, {
    props: {
      pending: false,
      kind: "image",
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

  it("keeps the collapsed row to its title and reveals image limits on disclosure", async () => {
    const wrapper = render({ spec: CATALOG_IMAGE_SPEC, kind: "image" });
    const toggle = wrapper.get('[data-testid="model-spec-toggle"]');
    expect(toggle.text()).toBe(message("settings.ai.models.spec.title"));
    expect(wrapper.find('[data-testid="model-spec-detail"]').exists()).toBe(false);

    await toggle.trigger("click");

    const references = wrapper.get('[data-testid="model-spec-references-image"]');
    expect(references.text()).toContain(message("settings.ai.models.spec.references.label"));
    expect(references.text()).toContain(message("settings.ai.models.spec.references.count", { count: 3 }));
    expect(references.text()).toContain(message("settings.ai.models.spec.perImageSize", { size: "10 MiB" }));
    const frames = wrapper.get('[data-testid="model-spec-frames-image"]');
    expect(frames.text()).toContain("1:1");
    wrapper.unmount();
  });

  it("renders video durations in seconds and the reference budget in mebibytes", async () => {
    const wrapper = render({ spec: CATALOG_VIDEO_SPEC, kind: "video" });
    await wrapper.get('[data-testid="model-spec-toggle"]').trigger("click");

    const durations = wrapper.get('[data-testid="model-spec-durations"]');
    expect(durations.text()).toContain(message("settings.ai.models.spec.durations.seconds", { seconds: 5 }));
    expect(durations.text()).toContain(message("settings.ai.models.spec.durations.seconds", { seconds: 10 }));
    const references = wrapper.get('[data-testid="model-spec-references-video"]');
    expect(references.text()).toContain(message("settings.ai.models.spec.references.count", { count: 1 }));
    expect(references.text()).toContain(message("settings.ai.models.spec.perImageSize", { size: "8.0 MiB" }));
    expect(wrapper.get('[data-testid="model-spec-frames-video"]').text()).toContain("16:9");
    wrapper.unmount();
  });

  it("stays hidden for chat models or specs with no media contract", () => {
    const textOnly = render({ spec: PROTOCOL_TEXT_SPEC, kind: "chat" });
    expect(textOnly.find("section").exists()).toBe(false);
    textOnly.unmount();

    const chatReading = render({ spec: CATALOG_IMAGE_SPEC, kind: "chat" });
    expect(chatReading.find("section").exists()).toBe(false);
    chatReading.unmount();
  });
});
