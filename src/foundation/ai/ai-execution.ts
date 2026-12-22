import type { AiModelDefinition } from "../../shared/contracts/generated/ai/AiModelDefinition";
import type { AiRoutingDefaults } from "../../shared/contracts/generated/ai/AiRoutingDefaults";
import type { ExternalAgentSettings } from "../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { RoutingPurpose } from "../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskTarget } from "../../shared/contracts/generated/ai/TaskTarget";
import { routingCapabilities } from "../../shared/contracts/generated/core/contract-values";
import type { StrictOmit } from "../../shared/contracts/strict-omit";
import { createAppError } from "../errors/app-error";
import { useAiSettingsStore } from "./ai-settings-store";
import { modelSupportsCapability, type AiModelSettings } from "./schema/model-settings";
import type { ResolvedAiModelTarget, ResolvedAiTaskTarget } from "./schema/models";
import { formatTargetKey } from "./target-key";

export type RoutingSlotKey = Exclude<keyof AiRoutingDefaults, "fallbackPolicy">;

const DEFAULT_TARGET_FIELD_BY_PURPOSE: Record<RoutingPurpose, Exclude<RoutingSlotKey, "defaultTarget">> = {
  writing: "writing",
  agent: "agent",
  "visual-understanding": "visualUnderstanding",
  translation: "translation",
  "image-generation": "imageGeneration",
  "video-generation": "videoGeneration",
};

export interface ExecutionTargetOption {
  value: string;
  label: string;
  target: TaskTarget;
}

const ROUTING_PURPOSES = Object.keys(DEFAULT_TARGET_FIELD_BY_PURPOSE) as readonly RoutingPurpose[];
export const ALL_ROUTING_SLOTS: readonly RoutingSlotKey[] = [
  "defaultTarget",
  "writing",
  "agent",
  "visualUnderstanding",
  "translation",
  "imageGeneration",
  "videoGeneration",
];

export function pruneFallbackChain(
  defaults: AiModelSettings["defaults"],
  predicate: (target: TaskTarget) => boolean,
) {
  if (defaults.fallbackPolicy.mode !== "ordered_chain") return;
  defaults.fallbackPolicy = {
    mode: "ordered_chain",
    chain: defaults.fallbackPolicy.chain.filter((target) => !predicate(target)),
  };
}

export function routingDefaultsKey(purpose: RoutingPurpose): Exclude<RoutingSlotKey, "defaultTarget"> {
  return DEFAULT_TARGET_FIELD_BY_PURPOSE[purpose];
}

export function isBuiltinAgentModel(model: Pick<AiModelDefinition, "kind" | "traits">): boolean {
  return model.kind === "chat" && model.traits.includes("tools");
}

export function modelSupportsPurpose(
  model: Pick<AiModelDefinition, "kind" | "traits">,
  purpose: RoutingPurpose,
): boolean {
  return modelSupportsCapability(model, routingCapabilities[purpose]);
}

function targetNamesModel(target: TaskTarget | null | undefined, connectionId: string, modelId: string) {
  return target?.type === "model" && target.connectionId === connectionId && target.modelId === modelId;
}

function targetNamesConnection(target: TaskTarget | null | undefined, connectionId: string) {
  return target?.type === "model" && target.connectionId === connectionId;
}

export function routingSlotsUsingModel(
  defaults: AiModelSettings["defaults"],
  connectionId: string,
  modelId: string,
): RoutingSlotKey[] {
  return ALL_ROUTING_SLOTS.filter((slot) => targetNamesModel(defaults[slot], connectionId, modelId));
}

export function routingSlotsUsingConnection(
  defaults: AiModelSettings["defaults"],
  connectionId: string,
): RoutingSlotKey[] {
  return ALL_ROUTING_SLOTS.filter((slot) => targetNamesConnection(defaults[slot], connectionId));
}

export function isDefaultModelTarget(
  defaults: AiModelSettings["defaults"],
  connectionId: string,
  modelId: string,
): boolean {
  return routingSlotsUsingModel(defaults, connectionId, modelId).length > 0;
}

export function defaultPurposesOfModel(
  defaults: AiModelSettings["defaults"],
  connectionId: string,
  modelId: string,
): RoutingPurpose[] {
  return ROUTING_PURPOSES.filter((purpose) =>
    targetNamesModel(defaults[routingDefaultsKey(purpose)], connectionId, modelId),
  );
}

export function purposesUnsupportedByModel(
  purposes: readonly RoutingPurpose[],
  model: Pick<AiModelDefinition, "kind" | "traits">,
): RoutingPurpose[] {
  return purposes.filter((purpose) => !modelSupportsPurpose(model, purpose));
}

export function defaultExecutionTarget(
  settings: AiModelSettings,
  purpose: RoutingPurpose,
): TaskTarget | null {
  const target = settings.defaults[routingDefaultsKey(purpose)] ?? settings.defaults.defaultTarget;
  return target ? { ...target } : null;
}

const AI_TARGET_UNCONFIGURED = "ai_target_unconfigured";

/**
 * Subscription-first Desktop Agents natively support Agent, Writing, Translation, and Visual
 * Understanding using the user's existing CLI membership. Image and video slots require explicit
 * opt-in via `deliverables`.
 */
function agentSupportsPurpose(
  agent: Pick<ExternalAgentSettings, "enabled" | "deliverables">,
  purpose?: RoutingPurpose,
): boolean {
  if (!agent.enabled) return false;
  if (purpose === "image-generation") return agent.deliverables.includes("image");
  if (purpose === "video-generation") return agent.deliverables.includes("video");
  return true;
}

function resolveModelTarget(
  settings: AiModelSettings,
  purpose: RoutingPurpose,
  target: Extract<TaskTarget, { type: "model" }>,
): ResolvedAiModelTarget | undefined {
  const connection = settings.connections.find(({ id }) => id === target.connectionId);
  if (!connection?.enabled) return undefined;
  const model = connection.models.find(({ id }) => id === target.modelId);
  if (!model || !modelSupportsPurpose(model, purpose)) return undefined;
  return { type: "model", connection, model };
}

export function resolveExecutionTarget(
  settings: AiModelSettings,
  purpose: RoutingPurpose,
  target?: TaskTarget,
): ResolvedAiTaskTarget | undefined {
  const selected = target ?? defaultExecutionTarget(settings, purpose);
  if (!selected) return undefined;
  if (selected.type === "model") return resolveModelTarget(settings, purpose, selected);
  const agent = settings.desktopAgents.find(({ kind }) => kind === selected.runtimeKind);
  return agent && agentSupportsPurpose(agent, purpose) ? selected : undefined;
}

export async function loadAiExecutionTarget(
  purpose: RoutingPurpose,
  target?: TaskTarget,
): Promise<ResolvedAiTaskTarget> {
  const store = useAiSettingsStore();
  await store.ensureLoaded();
  if (store.loadError) throw store.loadError;
  const resolved = resolveExecutionTarget(store.settings, purpose, target);
  if (!resolved)
    throw createAppError(AI_TARGET_UNCONFIGURED, `No usable AI executor is configured for ${purpose}`);
  return resolved;
}

export function aiExecutionTargetPayload(target: ResolvedAiTaskTarget, temperature = 0.2) {
  return target.type === "agent"
    ? { ...target }
    : {
        type: "model" as const,
        connectionId: target.connection.id,
        modelId: target.model.id,
        temperature,
      };
}

export function availableModelTargets(
  settings: Pick<AiModelSettings, "connections">,
  purpose?: RoutingPurpose,
): (StrictOmit<ExecutionTargetOption, "target"> & { target: Extract<TaskTarget, { type: "model" }> })[] {
  return settings.connections
    .filter((connection) => connection.enabled)
    .flatMap((connection) =>
      connection.models
        .filter((model) => !purpose || modelSupportsPurpose(model, purpose))
        .map((model) => {
          const target: Extract<TaskTarget, { type: "model" }> = {
            type: "model",
            connectionId: connection.id,
            modelId: model.id,
          };
          return {
            value: formatTargetKey(target),
            label: `${model.name} · ${connection.name}`,
            target,
          };
        }),
    );
}

export function availableExecutionTargets(
  settings: Pick<AiModelSettings, "connections" | "desktopAgents">,
  purpose?: RoutingPurpose,
): ExecutionTargetOption[] {
  const agents = settings.desktopAgents
    .filter((agent) => agentSupportsPurpose(agent, purpose))
    .map(({ kind }) => {
      const target: TaskTarget = { type: "agent", runtimeKind: kind };
      return { value: formatTargetKey(target), label: kind, target };
    });
  return [...availableModelTargets(settings, purpose), ...agents];
}
