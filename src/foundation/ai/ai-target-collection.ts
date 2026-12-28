import type { AiModelDefinition } from "../../shared/contracts/generated/ai/AiModelDefinition";
import type { ExternalAgentSettings } from "../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { ProviderDescriptor } from "../../shared/contracts/generated/ai/ProviderDescriptor";
import type { RoutingPurpose } from "../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskTarget } from "../../shared/contracts/generated/ai/TaskTarget";
import { routingCapabilities } from "../../shared/contracts/generated/core/contract-values";
import type { StrictOmit } from "../../shared/contracts/strict-omit";
import { modelSupportsCapability, type AiModelSettings } from "./schema/model-settings";
import { formatTargetKey } from "./target-key";

export type ExecutionTargetTier = "knovum_cloud" | "custom_model" | "desktop_agent";

export const KNOVUM_CLOUD_PROVIDER_ID = "knovum_cloud" as const;

function isKnovumCloudProvider(providerId: string): boolean {
  return providerId === KNOVUM_CLOUD_PROVIDER_ID;
}

export interface ExecutionTargetOption {
  value: string;
  label: string;
  target: TaskTarget;
  tier: ExecutionTargetTier;
}

export type ModelExecutionTargetOption = StrictOmit<ExecutionTargetOption, "target"> & {
  target: Extract<TaskTarget, { type: "model" }>;
};

export interface ModelTargetFilterOptions {
  readonly excludeConnectionId?: string | undefined;
  readonly excludeModel?: { readonly connectionId: string; readonly modelId: string } | undefined;
  readonly providers?: readonly ProviderDescriptor[] | undefined;
}

export function modelSupportsPurpose(
  model: Pick<AiModelDefinition, "kind" | "traits">,
  purpose: RoutingPurpose,
): boolean {
  return modelSupportsCapability(model, routingCapabilities[purpose]);
}

export function providerSupportsPurpose(
  providerId: string,
  purpose: RoutingPurpose,
  providers?: readonly ProviderDescriptor[],
): boolean {
  if (purpose !== "agent" || !providers?.length) return true;
  const descriptor = providers.find((provider) => provider.id === providerId);
  return !descriptor || descriptor.textProtocol !== null;
}

export function agentSupportsPurpose(
  agent: Pick<ExternalAgentSettings, "enabled" | "deliverables">,
  purpose?: RoutingPurpose,
): boolean {
  if (!agent.enabled) return false;
  if (purpose === "image-generation") return agent.deliverables.includes("image");
  if (purpose === "video-generation") return agent.deliverables.includes("video");
  return true;
}

function isExcludedModel(
  connectionId: string,
  modelId: string,
  excluded?: { readonly connectionId: string; readonly modelId: string },
): boolean {
  return excluded?.connectionId === connectionId && excluded.modelId === modelId;
}

function modelMatchesPurposes(
  model: Pick<AiModelDefinition, "kind" | "traits">,
  providerId: string,
  purposes: readonly RoutingPurpose[],
  providers?: readonly ProviderDescriptor[],
): boolean {
  return purposes.every(
    (purpose) =>
      modelSupportsPurpose(model, purpose) && providerSupportsPurpose(providerId, purpose, providers),
  );
}

function toModelTargetOption(
  conn: Pick<AiModelSettings["connections"][number], "id" | "name" | "provider">,
  model: Pick<AiModelDefinition, "id" | "name">,
  isCloud: boolean,
): ModelExecutionTargetOption {
  const target: Extract<TaskTarget, { type: "model" }> = {
    type: "model",
    connectionId: conn.id,
    modelId: model.id,
  };
  return {
    value: formatTargetKey(target),
    label: isCloud ? model.name : `${model.name} · ${conn.name}`,
    target,
    tier: isCloud ? "knovum_cloud" : "custom_model",
  };
}

export function collectModelTargets(
  settings: Pick<AiModelSettings, "connections">,
  purposes: readonly RoutingPurpose[],
  options: ModelTargetFilterOptions = {},
): ModelExecutionTargetOption[] {
  const cloud: ModelExecutionTargetOption[] = [];
  const custom: ModelExecutionTargetOption[] = [];
  for (const conn of settings.connections) {
    if (!conn.enabled || conn.id === options.excludeConnectionId) continue;
    const isCloud = isKnovumCloudProvider(conn.provider);
    const bucket = isCloud ? cloud : custom;
    for (const model of conn.models) {
      if (
        isExcludedModel(conn.id, model.id, options.excludeModel) ||
        !modelMatchesPurposes(model, conn.provider, purposes, options.providers)
      ) {
        continue;
      }
      bucket.push(toModelTargetOption(conn, model, isCloud));
    }
  }
  return [...cloud, ...custom];
}

export function collectAgentTargets(
  desktopAgents: readonly ExternalAgentSettings[],
  purposes: readonly RoutingPurpose[],
): ExecutionTargetOption[] {
  return desktopAgents
    .filter((agent) =>
      purposes.length === 0
        ? agentSupportsPurpose(agent)
        : purposes.every((purpose) => agentSupportsPurpose(agent, purpose)),
    )
    .map(({ kind }) => {
      const target: TaskTarget = { type: "agent", runtimeKind: kind };
      return { value: formatTargetKey(target), label: kind, target, tier: "desktop_agent" as const };
    });
}
