import {
  ALL_ROUTING_SLOTS,
  pruneFallbackChain,
  type RoutingSlotKey,
} from "../../../foundation/ai/ai-execution";
import { useAiSettingsStore } from "../../../foundation/ai/ai-settings-store";
import { createDefaultExternalAgentSettings } from "../../../foundation/ai/schema/external-agents";
import type { AiModelSettings } from "../../../foundation/ai/schema/model-settings";
import { mutateAiSettings } from "../../../foundation/ai/settings-mutations";
import type { AgentApprovalMode } from "../../../shared/contracts/generated/ai/AgentApprovalMode";
import type { ArtifactDeliverable } from "../../../shared/contracts/generated/ai/ArtifactDeliverable";
import type { ExternalAgentKind } from "../../../shared/contracts/generated/ai/ExternalAgentKind";
import type { ExternalAgentSettings } from "../../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { RouteFallbackPolicy } from "../../../shared/contracts/generated/ai/RouteFallbackPolicy";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";

const MEDIA_SLOT_BY_DELIVERABLE: ReadonlyArray<
  readonly [Extract<RoutingSlotKey, "imageGeneration" | "videoGeneration">, ArtifactDeliverable]
> = [
  ["imageGeneration", "image"],
  ["videoGeneration", "video"],
];

export interface ExternalAgentPolicyPatch {
  readonly enabled?: boolean | undefined;
  readonly deliverables?: readonly ArtifactDeliverable[] | undefined;
  readonly approvalMode?: AgentApprovalMode | undefined;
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

function clearRevokedDeliverableSlots(
  draft: AiModelSettings,
  kind: ExternalAgentKind,
  deliverables: readonly ArtifactDeliverable[],
) {
  for (const [slot, deliverable] of MEDIA_SLOT_BY_DELIVERABLE) {
    const target = draft.defaults[slot];
    if (target?.type === "agent" && target.runtimeKind === kind && !deliverables.includes(deliverable)) {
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
    deliverables: patch.deliverables ? [...patch.deliverables] : [...current.deliverables],
    approvalMode: patch.approvalMode ?? current.approvalMode,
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

export function setBuiltinAgentApprovalMode(approvalMode: AgentApprovalMode): Promise<void> {
  return mutateAiSettings(() =>
    useAiSettingsStore().commit((draft) => {
      draft.builtinAgent = { ...draft.builtinAgent, approvalMode };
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
      else clearRevokedDeliverableSlots(draft, kind, next.deliverables);
    }),
  );
}
