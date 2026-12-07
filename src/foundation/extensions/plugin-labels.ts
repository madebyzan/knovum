import { useI18n } from "vue-i18n";

import type { PluginComponent } from "../../shared/contracts/generated/extensions/PluginComponent";
import type { PluginSource } from "../../shared/contracts/generated/extensions/PluginSource";

export interface PluginLabel {
  readonly name: string;
  readonly description: string | null | undefined;
}

export interface PluginComponentPresentation {
  readonly kindLabel: string;
  readonly name: string;
  readonly description: string | null | undefined;
  readonly diagnostic: string | null | undefined;
}

const KNOWN_COMPONENT_KINDS = new Set(["skill", "mcp", "app", "connector", "extension", "manifest"]);

const DIAGNOSTIC_KEY_BY_CODE: Readonly<Record<string, string>> = {
  "requires-explicit-installed-executable-and-process-authorization":
    "extensions.plugins.componentDiagnostics.processAuthorizationRequired",
};

export function summarizePluginCapabilities(components: readonly PluginComponent[]) {
  const skillNames = new Set<string>();
  const serviceNames = new Set<string>();
  for (const component of components) {
    if (!component.supported) continue;
    if (component.kind === "skill") skillNames.add(component.name);
    else if (component.kind === "mcp" || component.kind === "app") serviceNames.add(component.name);
  }
  return {
    skillCount: skillNames.size,
    serviceCount: serviceNames.size,
  };
}

export function usePluginLabels() {
  const { t, te } = useI18n();

  function describePlugin(source: PluginSource, name: string, description?: string | null): PluginLabel {
    if (source.type === "bundled") {
      const base = `extensions.bundled.${name}`;
      return {
        name: te(`${base}.name`) ? t(`${base}.name`) : name,
        description: te(`${base}.description`) ? t(`${base}.description`) : description,
      };
    }
    return { name, description };
  }

  function describePluginSkill(
    source: PluginSource,
    pluginName: string,
    skillName: string,
    description?: string | null,
  ): PluginLabel {
    if (source.type === "bundled") {
      const base = `extensions.bundled.${pluginName}.skills.${skillName}`;
      return {
        name: te(`${base}.name`) ? t(`${base}.name`) : skillName,
        description: te(`${base}.description`) ? t(`${base}.description`) : description,
      };
    }
    return { name: skillName, description };
  }

  function formatComponentKind(kind: string): string {
    return KNOWN_COMPONENT_KINDS.has(kind) ? t(`extensions.plugins.componentKinds.${kind}`) : kind;
  }

  function formatComponentDiagnostic(diagnostic: string | null | undefined): string | null | undefined {
    if (!diagnostic) return diagnostic;
    const key = DIAGNOSTIC_KEY_BY_CODE[diagnostic];
    return key ? t(key) : diagnostic;
  }

  function describePluginComponent(
    source: PluginSource,
    pluginName: string,
    component: PluginComponent,
  ): PluginComponentPresentation {
    const label =
      component.kind === "skill"
        ? describePluginSkill(source, pluginName, component.name, component.description)
        : { name: component.name, description: component.description };
    return {
      kindLabel: formatComponentKind(component.kind),
      name: label.name,
      description: label.description,
      diagnostic: formatComponentDiagnostic(component.diagnostic),
    };
  }

  function formatCapabilitySummary(components: readonly PluginComponent[]): string {
    const { skillCount, serviceCount } = summarizePluginCapabilities(components);
    const parts: string[] = [];
    if (skillCount > 0)
      parts.push(t("extensions.plugins.capabilityCounts.skills", { count: skillCount }, skillCount));
    if (serviceCount > 0) {
      parts.push(t("extensions.plugins.capabilityCounts.services", { count: serviceCount }, serviceCount));
    }
    return parts.join(" · ");
  }

  return {
    describePlugin,
    describePluginSkill,
    describePluginComponent,
    formatCapabilitySummary,
  };
}
