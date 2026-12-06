import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent } from "vue";

import type { PluginComponent } from "../../../shared/contracts/generated/extensions/PluginComponent";
import { i18n } from "../../i18n/instance";
import { summarizePluginCapabilities, usePluginLabels } from "../plugin-labels";

function mountLabels() {
  let api!: ReturnType<typeof usePluginLabels>;
  const wrapper = mount(
    defineComponent({
      setup() {
        api = usePluginLabels();
        return () => null;
      },
    }),
    { global: { plugins: [i18n] } },
  );
  return { api, unmount: () => wrapper.unmount() };
}

describe("plugin labels and capability summaries", () => {
  it("deduplicates app and mcp entries for the same service and excludes unsupported components", () => {
    const components: PluginComponent[] = [
      {
        name: "evidence-synthesis",
        kind: "skill",
        description: "Synthesize",
        supported: true,
        diagnostic: null,
      },
      { name: "contradiction-audit", kind: "skill", description: "Audit", supported: true, diagnostic: null },
      { name: "github", kind: "mcp", description: null, supported: true, diagnostic: null },
      { name: "github", kind: "app", description: "GitHub", supported: true, diagnostic: null },
      { name: "broken", kind: "mcp", description: null, supported: false, diagnostic: "unsupported" },
    ];
    expect(summarizePluginCapabilities(components)).toEqual({ skillCount: 2, serviceCount: 1 });
  });

  it("resolves bundled plugin and skill labels while falling back cleanly for unknown bundled slugs", () => {
    const { api, unmount } = mountLabels();
    try {
      const bundled = api.describePlugin(
        { type: "bundled", name: "evidence-research" },
        "evidence-research",
        "Fallback",
      );
      expect(bundled.name).not.toBe("evidence-research");
      expect(bundled.name).not.toContain("extensions.bundled.");

      const unknown = api.describePlugin(
        { type: "bundled", name: "custom-preview" },
        "custom-preview",
        "Custom fallback",
      );
      expect(unknown).toEqual({ name: "custom-preview", description: "Custom fallback" });

      const skill = api.describePluginSkill(
        { type: "bundled", name: "evidence-research" },
        "evidence-research",
        "evidence-synthesis",
        "Raw description",
      );
      expect(skill.name).not.toBe("evidence-synthesis");
      expect(skill.description).not.toBe("Raw description");

      const processComponent = api.describePluginComponent({ type: "directory", path: "/plugin" }, "custom", {
        name: "local-runner",
        kind: "mcp",
        description: null,
        supported: true,
        diagnostic: "requires-explicit-installed-executable-and-process-authorization",
      });
      expect(processComponent.diagnostic).not.toBe(
        "requires-explicit-installed-executable-and-process-authorization",
      );
    } finally {
      unmount();
    }
  });
});
