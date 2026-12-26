import { z } from "zod";

import type { AiModelDefinition } from "../../../shared/contracts/generated/ai/AiModelDefinition";
import type { AiSettings } from "../../../shared/contracts/generated/ai/AiSettings";
import type { ArtifactDeliverable } from "../../../shared/contracts/generated/ai/ArtifactDeliverable";
import type { ExecutionCapability } from "../../../shared/contracts/generated/ai/ExecutionCapability";
import type { ProviderDescriptor } from "../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { RoutingPurpose } from "../../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import { routingCapabilities } from "../../../shared/contracts/generated/core/contract-values";
import { externalAgentSettingsSchema } from "./external-agents";
import { aiConnectionSettingsSchema, aiDefaultsSchema, builtinAgentSettingsSchema } from "./models";

type SettingsRefinement = z.core.$RefinementCtx<AiSettings>;

const baseAiModelSettingsSchema = z
  .object({
    connections: z.array(aiConnectionSettingsSchema),
    builtinAgent: builtinAgentSettingsSchema.default({ approvalMode: "workspace_auto" }),
    desktopAgents: z.array(externalAgentSettingsSchema),
    defaults: aiDefaultsSchema,
  })
  .strict();

export function createAiModelSettingsSchema(
  providers?: readonly ProviderDescriptor[],
): z.ZodType<AiSettings> {
  return baseAiModelSettingsSchema.superRefine((settings, context) => {
    rejectDuplicateConnections(settings, context);
    rejectDuplicateDesktopAgents(settings, context);
    if (providers?.length) {
      rejectUnsupportedProviderModelKinds(settings, providers, context);
    }
    rejectInvalidDefaultTargets(settings, context, providers);
  });
}

export const aiModelSettingsSchema = createAiModelSettingsSchema();

export type AiModelSettings = z.infer<typeof aiModelSettingsSchema>;

export const DEFAULT_AI_MODEL_SETTINGS: AiModelSettings = {
  connections: [],
  builtinAgent: { approvalMode: "workspace_auto" },
  desktopAgents: [],
  defaults: aiDefaultsSchema.parse({}),
};

export function modelSupportsCapability(
  model: Pick<AiModelDefinition, "kind" | "traits">,
  capability: ExecutionCapability,
): boolean {
  switch (capability) {
    case "text-generation":
      return model.kind === "chat";
    case "tool-calling":
      return model.kind === "chat" && model.traits.includes("tools");
    case "vision-understanding":
      return model.kind === "chat" && model.traits.includes("vision");
    case "image-generation":
      return model.kind === "image";
    case "video-generation":
      return model.kind === "video";
  }
}

function rejectDuplicateConnections(settings: AiSettings, context: SettingsRefinement) {
  if (new Set(settings.connections.map(({ id }) => id)).size !== settings.connections.length) {
    context.addIssue({ code: "custom", path: ["connections"], message: "Duplicate AI connection id" });
  }
}

function rejectDuplicateDesktopAgents(settings: AiSettings, context: SettingsRefinement) {
  if (new Set(settings.desktopAgents.map(({ kind }) => kind)).size !== settings.desktopAgents.length) {
    context.addIssue({ code: "custom", path: ["desktopAgents"], message: "Duplicate desktop agent" });
  }
}

function rejectUnsupportedProviderModelKinds(
  settings: AiSettings,
  providers: readonly ProviderDescriptor[],
  context: SettingsRefinement,
) {
  for (let connIndex = 0; connIndex < settings.connections.length; connIndex++) {
    const connection = settings.connections[connIndex]!;
    const descriptor = providers.find((provider) => provider.id === connection.provider);
    if (!descriptor) continue;
    for (let modelIndex = 0; modelIndex < connection.models.length; modelIndex++) {
      const model = connection.models[modelIndex]!;
      if (!descriptor.supportedModelKinds.includes(model.kind)) {
        context.addIssue({
          code: "custom",
          path: ["connections", connIndex, "models", modelIndex, "kind"],
          message: `Provider ${descriptor.id} does not support ${model.kind} models`,
        });
      }
    }
  }
}

function requiredAgentDeliverable(purpose: RoutingPurpose): ArtifactDeliverable | undefined {
  if (purpose === "image-generation") return "image";
  if (purpose === "video-generation") return "video";
  return undefined;
}

function validateTarget(
  settings: AiSettings,
  entry: readonly [TaskTarget, RoutingPurpose],
  context: SettingsRefinement,
  providers?: readonly ProviderDescriptor[],
) {
  const [target, purpose] = entry;
  if (target.type === "agent") {
    const configured = settings.desktopAgents.find(({ kind }) => kind === target.runtimeKind);
    if (!configured?.enabled) {
      context.addIssue({ code: "custom", message: "Default desktop Agent is not enabled" });
      return;
    }
    const deliverable = requiredAgentDeliverable(purpose);
    if (deliverable && !configured.deliverables.includes(deliverable)) {
      context.addIssue({
        code: "custom",
        message: `Desktop Agent ${target.runtimeKind} has not enabled ${deliverable} artifact delivery`,
      });
    }
    return;
  }
  const capability = routingCapabilities[purpose];
  if (!resolvesToPurpose(settings.connections, target, purpose, providers)) {
    context.addIssue({ code: "custom", message: `Invalid ${capability} model target` });
  }
}

function rejectInvalidDefaultTargets(
  settings: AiSettings,
  context: SettingsRefinement,
  providers?: readonly ProviderDescriptor[],
) {
  const targets: ReadonlyArray<readonly [TaskTarget | null, RoutingPurpose]> = [
    [settings.defaults.writing, "writing"],
    [settings.defaults.agent, "agent"],
    [settings.defaults.visualUnderstanding, "visual-understanding"],
    [settings.defaults.translation, "translation"],
    [settings.defaults.imageGeneration, "image-generation"],
    [settings.defaults.videoGeneration, "video-generation"],
  ];

  for (const [target, purpose] of targets) {
    if (target) validateTarget(settings, [target, purpose], context, providers);
  }
}

function resolvesToPurpose(
  connections: AiSettings["connections"],
  target: Extract<TaskTarget, { type: "model" }>,
  purpose: RoutingPurpose,
  providers?: readonly ProviderDescriptor[],
) {
  const connection = connections.find(({ id }) => id === target.connectionId);
  if (!connection?.enabled) return false;
  const model = connection.models.find(({ id }) => id === target.modelId);
  if (!model || !modelSupportsCapability(model, routingCapabilities[purpose])) return false;
  if (purpose === "agent" && providers?.length) {
    const descriptor = providers.find((provider) => provider.id === connection.provider);
    if (descriptor && descriptor.chatProtocol === null) return false;
  }
  return true;
}
