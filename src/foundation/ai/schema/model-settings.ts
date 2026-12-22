import { z } from "zod";

import type { AiModelDefinition } from "../../../shared/contracts/generated/ai/AiModelDefinition";
import type { AiSettings } from "../../../shared/contracts/generated/ai/AiSettings";
import type { ArtifactDeliverable } from "../../../shared/contracts/generated/ai/ArtifactDeliverable";
import type { ExecutionCapability } from "../../../shared/contracts/generated/ai/ExecutionCapability";
import type { RoutingPurpose } from "../../../shared/contracts/generated/ai/RoutingPurpose";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import { routingCapabilities } from "../../../shared/contracts/generated/core/contract-values";
import { externalAgentSettingsSchema } from "./external-agents";
import { aiConnectionSettingsSchema, aiDefaultsSchema, builtinAgentSettingsSchema } from "./models";

type SettingsRefinement = z.core.$RefinementCtx<AiSettings>;

export const aiModelSettingsSchema = z
  .object({
    connections: z.array(aiConnectionSettingsSchema),
    builtinAgent: builtinAgentSettingsSchema.default({ approvalMode: "workspace_auto" }),
    desktopAgents: z.array(externalAgentSettingsSchema),
    defaults: aiDefaultsSchema,
  })
  .strict()
  .superRefine((settings, context) => {
    rejectDuplicateConnections(settings, context);
    rejectDuplicateDesktopAgents(settings, context);
    rejectInvalidDefaultTargets(settings, context);
    rejectInvalidFallbackChain(settings, context);
  });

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

function requiredAgentDeliverable(purpose: RoutingPurpose | undefined): ArtifactDeliverable | undefined {
  if (purpose === "image-generation") return "image";
  if (purpose === "video-generation") return "video";
  return undefined;
}

function validateTarget(
  settings: AiSettings,
  target: TaskTarget,
  purpose: RoutingPurpose | undefined,
  context: SettingsRefinement,
) {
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
  const capability = purpose ? routingCapabilities[purpose] : undefined;
  if (!resolvesToCapability(settings.connections, target, capability)) {
    context.addIssue({ code: "custom", message: `Invalid ${capability ?? "default"} model target` });
  }
}

function rejectInvalidDefaultTargets(settings: AiSettings, context: SettingsRefinement) {
  const targets: ReadonlyArray<readonly [TaskTarget | null, RoutingPurpose | undefined]> = [
    [settings.defaults.defaultTarget, undefined],
    [settings.defaults.writing, "writing"],
    [settings.defaults.agent, "agent"],
    [settings.defaults.visualUnderstanding, "visual-understanding"],
    [settings.defaults.translation, "translation"],
    [settings.defaults.imageGeneration, "image-generation"],
    [settings.defaults.videoGeneration, "video-generation"],
  ];

  for (const [target, purpose] of targets) {
    if (target) validateTarget(settings, target, purpose, context);
  }
}

function rejectInvalidFallbackChain(settings: AiSettings, context: SettingsRefinement) {
  if (settings.defaults.fallbackPolicy.mode !== "ordered_chain") return;
  for (const target of settings.defaults.fallbackPolicy.chain) {
    validateTarget(settings, target, undefined, context);
  }
}

function resolvesToCapability(
  connections: AiSettings["connections"],
  target: Extract<TaskTarget, { type: "model" }>,
  capability: ExecutionCapability | undefined,
) {
  const connection = connections.find(({ id }) => id === target.connectionId);
  if (!connection?.enabled) return false;
  const model = connection.models.find(({ id }) => id === target.modelId);
  return Boolean(model && (!capability || modelSupportsCapability(model, capability)));
}
