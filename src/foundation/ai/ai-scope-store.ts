import { cloneDeep } from "es-toolkit";
import pLimit from "p-limit";
import { defineStore } from "pinia";
import { reactive } from "vue";
import { z } from "zod";

import type { PrivacyTier } from "../../shared/contracts/generated/ai/PrivacyTier";
import type { RoutingPurpose } from "../../shared/contracts/generated/ai/RoutingPurpose";
import type { SpaceAiPolicy } from "../../shared/contracts/generated/ai/SpaceAiPolicy";
import type { TaskTarget } from "../../shared/contracts/generated/ai/TaskTarget";
import { privacyTiers } from "../../shared/contracts/generated/core/contract-values";
import { invokeCommand } from "../ipc/invoke-command";
import { defaultExecutionTarget, resolveExecutionTarget, ROUTING_PURPOSES } from "./ai-execution";
import { useAiSettingsStore } from "./ai-settings-store";
import { executionTargetSchema, isLoopbackEndpoint } from "./schema/models";

type TargetScopeOrigin = "session" | "space" | "global" | "none";

const routingPurposeSchema = z.enum(ROUTING_PURPOSES as [RoutingPurpose, ...RoutingPurpose[]]);
const spaceAiPolicySchema: z.ZodType<SpaceAiPolicy> = z
  .object({
    spaceId: z.string().min(1),
    privacyTier: z.enum(privacyTiers),
    purposeTargets: z.partialRecord(routingPurposeSchema, executionTargetSchema),
  })
  .strict();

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
  const spaceLoadErrors = reactive<Record<string, unknown>>({});
  const loadedSpaces = new Set<string>();
  const inflightLoads = new Map<string, Promise<SpaceAiPolicy | undefined>>();
  const spaceWriteLimiters = new Map<string, ReturnType<typeof pLimit>>();

  function getSpaceWriteLimiter(spaceId: string) {
    let limiter = spaceWriteLimiters.get(spaceId);
    if (!limiter) {
      limiter = pLimit(1);
      spaceWriteLimiters.set(spaceId, limiter);
    }
    return limiter;
  }

  function ensureSpacePolicyLoaded(spaceId: string | undefined): Promise<SpaceAiPolicy | undefined> {
    if (!spaceId) return Promise.resolve(undefined);
    if (loadedSpaces.has(spaceId) && spacePolicies[spaceId]) {
      return Promise.resolve(spacePolicies[spaceId]);
    }
    const pending = inflightLoads.get(spaceId);
    if (pending) return pending;

    const loadPromise = (async () => {
      delete spaceLoadErrors[spaceId];
      try {
        const loaded = spaceAiPolicySchema.parse(
          await invokeCommand<SpaceAiPolicy>("plugin:spaces|get_space_ai_policy", {
            spaceId,
          }),
        );
        spacePolicies[spaceId] = loaded;
        loadedSpaces.add(spaceId);
        return loaded;
      } catch (error) {
        spaceLoadErrors[spaceId] = error;
        throw error;
      } finally {
        inflightLoads.delete(spaceId);
      }
    })();

    inflightLoads.set(spaceId, loadPromise);
    return loadPromise;
  }

  function getSpacePolicyError(spaceId: string | undefined): unknown {
    if (!spaceId) return undefined;
    return spaceLoadErrors[spaceId];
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

  function persistSpacePolicy(
    spaceId: string,
    buildPolicy: (current: SpaceAiPolicy) => SpaceAiPolicy,
  ): Promise<void> {
    return getSpaceWriteLimiter(spaceId)(async () => {
      if (!loadedSpaces.has(spaceId) && !spacePolicies[spaceId]) {
        await ensureSpacePolicyLoaded(spaceId);
      }
      const previous = spacePolicies[spaceId] ? cloneDeep(spacePolicies[spaceId]) : undefined;
      const wasLoaded = loadedSpaces.has(spaceId);
      const next = cloneDeep(buildPolicy(previous ?? emptyPolicy(spaceId)));
      spacePolicies[spaceId] = next;
      loadedSpaces.add(spaceId);
      try {
        const saved = spaceAiPolicySchema.parse(
          await invokeCommand<SpaceAiPolicy>("plugin:spaces|save_space_ai_policy", {
            policy: next,
          }),
        );
        spacePolicies[spaceId] = saved;
        delete spaceLoadErrors[spaceId];
      } catch (error) {
        if (previous) spacePolicies[spaceId] = previous;
        else delete spacePolicies[spaceId];
        if (!wasLoaded) loadedSpaces.delete(spaceId);
        throw error;
      }
    });
  }

  function setSpacePolicy(
    spaceId: string,
    purpose: RoutingPurpose,
    target: TaskTarget | undefined,
  ): Promise<void> {
    return persistSpacePolicy(spaceId, (current) => {
      const nextTargets = { ...current.purposeTargets };
      if (!target) delete nextTargets[purpose];
      else nextTargets[purpose] = { ...target };
      return {
        spaceId,
        privacyTier: current.privacyTier,
        purposeTargets: nextTargets,
      };
    });
  }

  function setSpacePrivacyTier(spaceId: string, privacyTier: PrivacyTier): Promise<void> {
    return persistSpacePolicy(spaceId, (current) => ({
      spaceId,
      privacyTier,
      purposeTargets: { ...current.purposeTargets },
    }));
  }

  function resolveEffectiveTarget(
    purpose: RoutingPurpose,
    context: { readonly spaceId?: string | undefined; readonly sessionId?: string | undefined },
  ): EffectiveTargetResolution {
    const settings = useAiSettingsStore().settings;
    const privacyTier = getSpacePrivacyTier(context.spaceId);

    const isUsable = (candidate: TaskTarget | null | undefined): candidate is TaskTarget => {
      if (!candidate) return false;
      const resolved = resolveExecutionTarget(settings, purpose, candidate);
      if (!resolved) return false;
      if (privacyTier === "local_only") {
        if (resolved.type === "agent") return false;
        return isLoopbackEndpoint(resolved.connection.baseUrl);
      }
      return true;
    };

    const sessionTarget = getSessionOverride(context.sessionId, purpose);
    if (isUsable(sessionTarget)) return { target: sessionTarget, origin: "session" };
    const spaceTarget = getSpacePolicy(context.spaceId, purpose);
    if (isUsable(spaceTarget)) return { target: spaceTarget, origin: "space" };
    const globalTarget = defaultExecutionTarget(settings, purpose);
    if (isUsable(globalTarget)) return { target: globalTarget, origin: "global" };
    return { target: undefined, origin: "none" };
  }

  return {
    ensureSpacePolicyLoaded,
    getSpacePolicyError,
    getSessionOverride,
    setSessionOverride,
    getSpacePolicy,
    setSpacePolicy,
    getSpacePrivacyTier,
    setSpacePrivacyTier,
    resolveEffectiveTarget,
  };
});
