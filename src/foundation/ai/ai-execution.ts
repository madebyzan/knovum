import type { AiModelDefinition } from "../../shared/contracts/generated/ai/AiModelDefinition";
import type { AiRoutingDefaults } from "../../shared/contracts/generated/ai/AiRoutingDefaults";
import type { ProviderDescriptor } from "../../shared/contracts/generated/ai/ProviderDescriptor";
import type { RoutingPurpose } from "../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskTarget } from "../../shared/contracts/generated/ai/TaskTarget";
import { createAppError } from "../errors/app-error";
import { useAiSettingsStore } from "./ai-settings-store";
import {
  agentSupportsPurpose,
  collectAgentTargets,
  collectModelTargets,
  modelSupportsPurpose,
  providerSupportsPurpose,
  type ExecutionTargetOption,
  type ModelExecutionTargetOption,
  type ModelTargetFilterOptions,
} from "./ai-target-collection";
import type { AiModelSettings } from "./schema/model-settings";
import type { ResolvedAiModelTarget, ResolvedAiTaskTarget } from "./schema/models";

export type RoutingSlotKey = keyof AiRoutingDefaults;

const DEFAULT_TARGET_FIELD_BY_PURPOSE: Record<RoutingPurpose, RoutingSlotKey> = {
  writing: "writing",
  agent: "agent",
  "visual-understanding": "visualUnderstanding",
  translation: "translation",
  "image-generation": "imageGeneration",
  "video-generation": "videoGeneration",
};

export const ROUTING_PURPOSES = Object.keys(DEFAULT_TARGET_FIELD_BY_PURPOSE) as readonly RoutingPurpose[];
export const ALL_ROUTING_SLOTS = Object.values(DEFAULT_TARGET_FIELD_BY_PURPOSE) as readonly RoutingSlotKey[];

export function routingDefaultsKey(purpose: RoutingPurpose): RoutingSlotKey {
  return DEFAULT_TARGET_FIELD_BY_PURPOSE[purpose];
}

export function routingPurposeForSlot(slot: RoutingSlotKey): RoutingPurpose {
  return ROUTING_PURPOSES.find((purpose) => DEFAULT_TARGET_FIELD_BY_PURPOSE[purpose] === slot)!;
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
  const target = settings.defaults[routingDefaultsKey(purpose)];
  return target ? { ...target } : null;
}

const AI_TARGET_UNCONFIGURED = "ai_target_unconfigured";

function resolveModelTarget(
  settings: AiModelSettings,
  purpose: RoutingPurpose,
  target: Extract<TaskTarget, { type: "model" }>,
  providers?: readonly ProviderDescriptor[],
): ResolvedAiModelTarget | undefined {
  const connection = settings.connections.find(({ id }) => id === target.connectionId);
  if (!connection?.enabled) return undefined;
  const model = connection.models.find(({ id }) => id === target.modelId);
  if (
    !model ||
    !modelSupportsPurpose(model, purpose) ||
    !providerSupportsPurpose(connection.provider, purpose, providers)
  ) {
    return undefined;
  }
  return { type: "model", connection, model };
}

export function resolveExecutionTarget(
  settings: AiModelSettings,
  purpose: RoutingPurpose,
  target?: TaskTarget,
  providers?: readonly ProviderDescriptor[],
): ResolvedAiTaskTarget | undefined {
  const selected = target ?? defaultExecutionTarget(settings, purpose);
  if (!selected) return undefined;
  if (selected.type === "model") return resolveModelTarget(settings, purpose, selected, providers);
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
  providers?: readonly ProviderDescriptor[],
): ModelExecutionTargetOption[] {
  return collectModelTargets(settings, purpose ? [purpose] : [], { providers });
}

export function availableExecutionTargets(
  settings: Pick<AiModelSettings, "connections" | "desktopAgents">,
  purpose?: RoutingPurpose,
  providers?: readonly ProviderDescriptor[],
): ExecutionTargetOption[] {
  const purposes = purpose ? [purpose] : [];
  return [
    ...collectModelTargets(settings, purposes, { providers }),
    ...collectAgentTargets(settings.desktopAgents, purposes),
  ];
}

export function compatibleReplacementTargets(
  settings: Pick<AiModelSettings, "connections" | "desktopAgents">,
  affectedSlots: readonly RoutingSlotKey[],
  options: ModelTargetFilterOptions = {},
): ExecutionTargetOption[] {
  const purposes = affectedSlots.map(routingPurposeForSlot);
  return [
    ...collectModelTargets(settings, purposes, options),
    ...collectAgentTargets(settings.desktopAgents, purposes),
  ];
}
