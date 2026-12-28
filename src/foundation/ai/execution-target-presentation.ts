import type { ExecutionTargetOption, ExecutionTargetTier } from "./ai-target-collection";

export const EXECUTION_TARGET_TIER_GROUP_KEYS: Record<ExecutionTargetTier, string> = {
  knovum_cloud: "ai.target.groups.knovumCloud",
  custom_model: "ai.target.groups.customModels",
  desktop_agent: "ai.target.groups.desktopAgents",
};

export const EXECUTION_TARGET_TIER_DESCRIPTION_KEYS: Record<ExecutionTargetTier, string> = {
  knovum_cloud: "ai.target.knovumCloud",
  custom_model: "ai.target.modelApi",
  desktop_agent: "ai.target.desktopAgent",
};

export function resolveExecutionTargetLabel(
  option: Pick<ExecutionTargetOption, "label" | "target">,
  agents?: readonly { readonly kind: string; readonly displayName: string }[],
): string {
  if (option.target.type !== "agent") return option.label;
  const { runtimeKind } = option.target;
  return agents?.find(({ kind }) => kind === runtimeKind)?.displayName ?? option.label;
}
