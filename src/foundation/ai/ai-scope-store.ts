import { defineStore } from "pinia";
import { reactive } from "vue";

import type { PrivacyTier } from "../../shared/contracts/generated/ai/PrivacyTier";
import type { RoutingPurpose } from "../../shared/contracts/generated/ai/RoutingPurpose";
import type { SpaceAiPolicy } from "../../shared/contracts/generated/ai/SpaceAiPolicy";
import type { TaskTarget } from "../../shared/contracts/generated/ai/TaskTarget";
import { invokeCommand } from "../ipc/invoke-command";
import { defaultExecutionTarget } from "./ai-execution";
import { useAiSettingsStore } from "./ai-settings-store";

export type TargetScopeOrigin = "session" | "space" | "global" | "none";

export interface EffectiveTargetResolution {
  readonly target: TaskTarget | undefined;
  readonly origin: TargetScopeOrigin;
}

function sessionKey(scopeId: string, purpose: RoutingPurpose): string {
  return `${scopeId}::${purpose}`;
}

function emptyPolicy(spaceId: string): SpaceAiPolicy {
  return { spaceId, privacyTier: "standard", purposeTargets: {} };
}

/**
 * Three-scope AI target evaluation state:
 * `effectiveTarget = sessionOverride ?? spacePolicy ?? globalRouteSlot`.
 *
 * - Session overrides live in memory for the active conversation/editor session.
 * - Space policies (per-purpose targets + `privacyTier`) are persisted in the Space SQLite
 *   database (`spaces_ai_policies`) so they survive backup/restore and are visible to Rust runtimes.
 */
export const useAiScopeStore = defineStore("ai-scope", () => {
  const sessionOverrides = reactive<Record<string, TaskTarget | undefined>>({});
  const spacePolicies = reactive<Record<string, SpaceAiPolicy>>({});
  const loadedSpaces = new Set<string>();

  async function ensureSpacePolicyLoaded(spaceId: string | undefined): Promise<SpaceAiPolicy | undefined> {
    if (!spaceId) return undefined;
    if (loadedSpaces.has(spaceId) && spacePolicies[spaceId]) {
      return spacePolicies[spaceId];
    }
    try {
      const loaded = await invokeCommand<SpaceAiPolicy>("plugin:spaces|get_space_ai_policy", {
        spaceId,
      });
      spacePolicies[spaceId] = loaded;
      loadedSpaces.add(spaceId);
      return loaded;
    } catch {
      const fallback = spacePolicies[spaceId] ?? emptyPolicy(spaceId);
      spacePolicies[spaceId] = fallback;
      return fallback;
    }
  }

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
    const target = spacePolicies[spaceId]?.purposeTargets[purpose];
    return target ? { ...target } : undefined;
  }

  function getSpacePrivacyTier(spaceId: string | undefined): PrivacyTier {
    if (!spaceId) return "standard";
    return spacePolicies[spaceId]?.privacyTier ?? "standard";
  }

  async function persistSpacePolicy(policy: SpaceAiPolicy): Promise<void> {
    const previous = spacePolicies[policy.spaceId];
    const wasLoaded = loadedSpaces.has(policy.spaceId);
    spacePolicies[policy.spaceId] = policy;
    loadedSpaces.add(policy.spaceId);
    try {
      const saved = await invokeCommand<SpaceAiPolicy>("plugin:spaces|save_space_ai_policy", {
        policy,
      });
      spacePolicies[policy.spaceId] = saved;
    } catch (error) {
      if (previous) spacePolicies[policy.spaceId] = previous;
      else delete spacePolicies[policy.spaceId];
      if (!wasLoaded) loadedSpaces.delete(policy.spaceId);
      throw error;
    }
  }

  function setSpacePolicy(
    spaceId: string,
    purpose: RoutingPurpose,
    target: TaskTarget | undefined,
  ): Promise<void> {
    const current = spacePolicies[spaceId] ?? emptyPolicy(spaceId);
    const nextTargets = { ...current.purposeTargets };
    if (!target) delete nextTargets[purpose];
    else nextTargets[purpose] = { ...target };
    return persistSpacePolicy({
      spaceId,
      privacyTier: current.privacyTier,
      purposeTargets: nextTargets,
    });
  }

  function setSpacePrivacyTier(spaceId: string, privacyTier: PrivacyTier): Promise<void> {
    const current = spacePolicies[spaceId] ?? emptyPolicy(spaceId);
    return persistSpacePolicy({
      spaceId,
      privacyTier,
      purposeTargets: { ...current.purposeTargets },
    });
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
    ensureSpacePolicyLoaded,
    getSessionOverride,
    setSessionOverride,
    getSpacePolicy,
    setSpacePolicy,
    getSpacePrivacyTier,
    setSpacePrivacyTier,
    resolveEffectiveTarget,
  };
});
