import { useStorage } from "@vueuse/core";
import { defineStore } from "pinia";
import { reactive } from "vue";

import type { RoutingPurpose } from "../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskTarget } from "../../shared/contracts/generated/ai/TaskTarget";
import { defaultExecutionTarget } from "./ai-execution";
import { useAiSettingsStore } from "./ai-settings-store";

export type TargetScopeOrigin = "session" | "space" | "global" | "none";

export interface EffectiveTargetResolution {
  readonly target: TaskTarget | undefined;
  readonly origin: TargetScopeOrigin;
}

type PurposeTargetMap = Partial<Record<RoutingPurpose, TaskTarget>>;

const SPACE_POLICIES_STORAGE_KEY = "knovum.ai.space-policies.v1";

function sessionKey(scopeId: string, purpose: RoutingPurpose): string {
  return `${scopeId}::${purpose}`;
}

/**
 * Three-scope AI target evaluation state:
 * `effectiveTarget = sessionOverride ?? spacePolicy ?? globalRouteSlot`.
 *
 * Switching targets inside a conversation or editor ONLY mutates the session scope
 * by default — never silently overwriting global routing defaults. Promotion to Space
 * or Global requires an explicit user action.
 */
export const useAiScopeStore = defineStore("ai-scope", () => {
  const sessionOverrides = reactive<Record<string, TaskTarget | undefined>>({});
  const spacePolicies = useStorage<Record<string, PurposeTargetMap>>(SPACE_POLICIES_STORAGE_KEY, {});

  function getSessionOverride(scopeId: string | undefined, purpose: RoutingPurpose): TaskTarget | undefined {
    if (!scopeId) return undefined;
    const target = sessionOverrides[sessionKey(scopeId, purpose)];
    return target ? { ...target } : undefined;
  }

  function setSessionOverride(scopeId: string, purpose: RoutingPurpose, target: TaskTarget | undefined) {
    const key = sessionKey(scopeId, purpose);
    if (!target) {
      delete sessionOverrides[key];
      return;
    }
    sessionOverrides[key] = { ...target };
  }

  function getSpacePolicy(spaceId: string | undefined, purpose: RoutingPurpose): TaskTarget | undefined {
    if (!spaceId) return undefined;
    const target = spacePolicies.value[spaceId]?.[purpose];
    return target ? { ...target } : undefined;
  }

  function setSpacePolicy(spaceId: string, purpose: RoutingPurpose, target: TaskTarget | undefined) {
    const current: PurposeTargetMap = { ...spacePolicies.value[spaceId] };
    if (!target) {
      delete current[purpose];
    } else {
      current[purpose] = { ...target };
    }
    if (Object.keys(current).length === 0) {
      const next = { ...spacePolicies.value };
      delete next[spaceId];
      spacePolicies.value = next;
    } else {
      spacePolicies.value = { ...spacePolicies.value, [spaceId]: current };
    }
  }

  function resolveEffectiveTarget(
    purpose: RoutingPurpose,
    context: { readonly spaceId?: string | undefined; readonly sessionId?: string | undefined },
  ): EffectiveTargetResolution {
    const sessionTarget = getSessionOverride(context.sessionId, purpose);
    if (sessionTarget) return { target: sessionTarget, origin: "session" };
    const spaceTarget = getSpacePolicy(context.spaceId, purpose);
    if (spaceTarget) return { target: spaceTarget, origin: "space" };
    const globalTarget = defaultExecutionTarget(useAiSettingsStore().settings, purpose);
    if (globalTarget) return { target: globalTarget, origin: "global" };
    return { target: undefined, origin: "none" };
  }

  return {
    getSessionOverride,
    setSessionOverride,
    getSpacePolicy,
    setSpacePolicy,
    resolveEffectiveTarget,
  };
});
