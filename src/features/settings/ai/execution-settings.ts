import {
  ALL_ROUTING_SLOTS,
  pruneFallbackChain,
  type RoutingSlotKey,
} from "../../../foundation/ai/ai-execution";
import { useAiSettingsStore } from "../../../foundation/ai/ai-settings-store";
import { createDefaultExternalAgentSettings } from "../../../foundation/ai/schema/external-agents";
import type { AiModelSettings } from "../../../foundation/ai/schema/model-settings";
import { mutateAiSettings } from "../../../foundation/ai/settings-mutations";
import type { ExternalAgentCapability } from "../../../shared/contracts/generated/ai/ExternalAgentCapability";
import type { ExternalAgentKind } from "../../../shared/contracts/generated/ai/ExternalAgentKind";
import type { ExternalAgentPermissionPolicy } from "../../../shared/contracts/generated/ai/ExternalAgentPermissionPolicy";
import type { ExternalAgentSettings } from "../../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { RouteFallbackPolicy } from "../../../shared/contracts/generated/ai/RouteFallbackPolicy";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";

const MEDIA_SLOT_BY_CAPABILITY: ReadonlyArray<
  readonly [Extract<RoutingSlotKey, "imageGeneration" | "videoGeneration">, ExternalAgentCapability]
> = [
  ["imageGeneration", "image-generation"],
  ["videoGeneration", "video-generation"],
];

export interface ExternalAgentPolicyPatch {
  readonly enabled?: boolean | undefined;
  readonly capabilities?: readonly ExternalAgentCapability[] | undefined;
  readonly permissionPolicy?: ExternalAgentPermissionPolicy | undefined;
  readonly downgradeOnUntrusted?: boolean | undefined;
}

function clearDisabledAgentReferences(draft: AiModelSettings, kind: ExternalAgentKind) {
  for (const slot of ALL_ROUTING_SLOTS) {
    const target = draft.defaults[slot];
    if (target?.type === "agent" && target.runtimeKind === kind) {
      draft.defaults[slot] = null;
    }
  }
  pruneFallbackChain(draft.defaults, (target) => target.type === "agent" && target.runtimeKind === kind);
}

function clearRevokedMediaSlots(
  draft: AiModelSettings,
  kind: ExternalAgentKind,
  capabilities: readonly ExternalAgentCapability[],
) {
  for (const [slot, capability] of MEDIA_SLOT_BY_CAPABILITY) {
    const target = draft.defaults[slot];
    if (target?.type === "agent" && target.runtimeKind === kind && !capabilities.includes(capability)) {
      draft.defaults[slot] = null;
    }
  }
}

function mergeExternalAgentSettings(
  current: ExternalAgentSettings,
  patch: ExternalAgentPolicyPatch,
): ExternalAgentSettings {
  return {
    ...current,
    enabled: patch.enabled ?? current.enabled,
    capabilities: patch.capabilities ? [...patch.capabilities] : [...current.capabilities],
    permissionPolicy: patch.permissionPolicy ?? current.permissionPolicy,
    downgradeOnUntrusted: patch.downgradeOnUntrusted ?? current.downgradeOnUntrusted,
  };
}

export function setDefaultExecutionTarget(key: RoutingSlotKey, target: TaskTarget | null): Promise<void> {
  return mutateAiSettings(() =>
    useAiSettingsStore().commit((draft) => {
      draft.defaults[key] = target ? { ...target } : null;
    }),
  );
}

export function setRouteFallbackPolicy(policy: RouteFallbackPolicy): Promise<void> {
  return mutateAiSettings(() =>
    useAiSettingsStore().commit((draft) => {
      draft.defaults.fallbackPolicy =
        policy.mode === "strict"
          ? { mode: "strict" }
          : { mode: "ordered_chain", chain: policy.chain.map((item) => ({ ...item })) };
    }),
  );
}

export function enableExternalAgent(kind: ExternalAgentKind): Promise<void> {
  return updateExternalAgent(kind, { enabled: true });
}

export function disableExternalAgent(kind: ExternalAgentKind): Promise<void> {
  return updateExternalAgent(kind, { enabled: false });
}

export function updateExternalAgent(kind: ExternalAgentKind, patch: ExternalAgentPolicyPatch): Promise<void> {
  return mutateAiSettings(() =>
    useAiSettingsStore().commit((draft) => {
      const index = draft.desktopAgents.findIndex((agent) => agent.kind === kind);
      const current =
        index >= 0 ? draft.desktopAgents[index]! : createDefaultExternalAgentSettings(kind, false);
      const next = mergeExternalAgentSettings(current, patch);
      if (index >= 0) draft.desktopAgents[index] = next;
      else draft.desktopAgents.push(next);

      if (!next.enabled) clearDisabledAgentReferences(draft, kind);
      else clearRevokedMediaSlots(draft, kind, next.capabilities);
    }),
  );
}
