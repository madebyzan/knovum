import type { ExternalAgentKind } from "../../shared/contracts/generated/ai/ExternalAgentKind";
import type { TaskTarget } from "../../shared/contracts/generated/ai/TaskTarget";

const MODEL_PREFIX = "model:";
const AGENT_PREFIX = "agent:";

/**
 * Deterministic, human-readable key for an execution target.
 * Replaces fragile `JSON.stringify(target)` keys across stores, selectors, and menus.
 */
export function formatTargetKey(target: TaskTarget): string {
  if (target.type === "agent") return `${AGENT_PREFIX}${target.runtimeKind}`;
  return `${MODEL_PREFIX}${encodeURIComponent(target.connectionId)}:${encodeURIComponent(target.modelId)}`;
}

export function parseTargetKey(key: string): TaskTarget | undefined {
  if (key.startsWith(AGENT_PREFIX)) {
    const runtimeKind = key.slice(AGENT_PREFIX.length);
    if (!runtimeKind) return undefined;
    return { type: "agent", runtimeKind: runtimeKind as ExternalAgentKind };
  }
  if (key.startsWith(MODEL_PREFIX)) {
    const rest = key.slice(MODEL_PREFIX.length);
    const separator = rest.indexOf(":");
    if (separator <= 0 || separator === rest.length - 1) return undefined;
    try {
      const connectionId = decodeURIComponent(rest.slice(0, separator));
      const modelId = decodeURIComponent(rest.slice(separator + 1));
      if (!connectionId || !modelId) return undefined;
      return { type: "model", connectionId, modelId };
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function targetsEqual(a: TaskTarget | null | undefined, b: TaskTarget | null | undefined): boolean {
  if (!a || !b) return a === b;
  return formatTargetKey(a) === formatTargetKey(b);
}
