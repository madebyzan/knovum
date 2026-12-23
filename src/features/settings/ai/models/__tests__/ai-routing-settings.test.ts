import { mount } from "@vue/test-utils";
import { expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";

import { createDefaultExternalAgentSettings } from "../../../../../foundation/ai/schema/external-agents";
import { DEFAULT_AI_MODEL_SETTINGS } from "../../../../../foundation/ai/schema/model-settings";
import AiRoutingSettings from "../presentation/AiRoutingSettings.vue";

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("../../../../../foundation/ai/use-execution-catalog-query", () => ({
  useExecutionCatalogQuery: () => ({
    data: ref({ agents: [{ kind: "codex", displayName: "OpenAI Codex" }] }),
  }),
}));
const Select = defineComponent({
  props: ["modelValue", "options", "label"],
  emits: ["update:modelValue"],
  setup: () => () => null,
});

it("emits a route mutation without changing the authoritative settings object", () => {
  const settings = structuredClone(DEFAULT_AI_MODEL_SETTINGS);
  settings.desktopAgents = [createDefaultExternalAgentSettings("codex", true)];
  settings.defaults.agent = { type: "agent", runtimeKind: "codex" };
  const previous = structuredClone(settings.defaults);
  const wrapper = mount(AiRoutingSettings, {
    props: { defaults: settings.defaults, connections: [], desktopAgents: settings.desktopAgents },
    global: { stubs: { UiSelect: Select, UiSettingsSection: { template: "<div><slot /></div>" } } },
  });
  wrapper.findAllComponents(Select)[0]!.vm.$emit("update:modelValue", "__unassigned__");
  expect(settings.defaults).toEqual(previous);
  expect(wrapper.emitted("updateRoute")).toEqual([["agent", null]]);
  wrapper.unmount();
});
