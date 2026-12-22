import { z } from "zod";

import type { AiConnectionSettings } from "../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { AiModelDefinition } from "../../../shared/contracts/generated/ai/AiModelDefinition";
import type { AiRoutingDefaults } from "../../../shared/contracts/generated/ai/AiRoutingDefaults";
import type { BuiltinAgentSettings } from "../../../shared/contracts/generated/ai/BuiltinAgentSettings";
import type { ChatModelTrait } from "../../../shared/contracts/generated/ai/ChatModelTrait";
import type { ModelKind } from "../../../shared/contracts/generated/ai/ModelKind";
import type { RouteFallbackPolicy } from "../../../shared/contracts/generated/ai/RouteFallbackPolicy";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import {
  chatModelTraits,
  executionCapabilities,
  modelKinds,
} from "../../../shared/contracts/generated/core/contract-values";
import { agentApprovalModeSchema, externalAgentKindSchema } from "./external-agents";

const PROVIDER_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/u;

export const aiProviderIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(PROVIDER_ID_PATTERN, "Invalid AI provider identifier");

export const aiCapabilitySchema = z.enum(executionCapabilities);
export const aiModelKindSchema: z.ZodType<ModelKind> = z.enum(modelKinds);
export const aiChatModelTraitSchema: z.ZodType<ChatModelTrait> = z.enum(chatModelTraits);
const INVALID_PROVIDER_URL = "Invalid AI provider URL";

export const aiConnectionBaseUrlSchema = z
  .string()
  .trim()
  .min(1)
  .superRefine((value, context) => {
    if (!URL.canParse(value)) {
      context.addIssue({ code: "custom", message: INVALID_PROVIDER_URL });
      return;
    }
    const url = new URL(value);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      !url.hostname ||
      url.username.length > 0 ||
      url.password.length > 0
    ) {
      context.addIssue({ code: "custom", message: INVALID_PROVIDER_URL });
    }
  });

export const aiModelDefinitionSchema = z
  .object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    model: z.string().trim().min(1),
    kind: aiModelKindSchema.default("chat"),
    traits: z.array(aiChatModelTraitSchema).default([]),
  })
  .strict()
  .superRefine((model, context) => {
    if (model.kind !== "chat" && model.traits.length > 0) {
      context.addIssue({
        code: "custom",
        path: ["traits"],
        message: "Only chat models may declare vision, tools, or reasoning traits",
      });
    }
  }) satisfies z.ZodType<AiModelDefinition>;

export const builtinAgentSettingsSchema: z.ZodType<BuiltinAgentSettings> = z
  .object({
    approvalMode: agentApprovalModeSchema.default("workspace_auto"),
  })
  .strict();

export const aiConnectionSettingsSchema = z
  .object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    provider: aiProviderIdSchema,
    baseUrl: aiConnectionBaseUrlSchema,
    enabled: z.boolean().default(true),
    models: z.array(aiModelDefinitionSchema),
  })
  .strict()
  .superRefine((connection, context) => {
    if (new Set(connection.models.map(({ id }) => id)).size !== connection.models.length) {
      context.addIssue({ code: "custom", path: ["models"], message: "Duplicate AI model id" });
    }
    if (new Set(connection.models.map(({ model }) => model)).size !== connection.models.length) {
      context.addIssue({
        code: "custom",
        path: ["models"],
        message: "Duplicate AI provider model identifier",
      });
    }
  }) satisfies z.ZodType<AiConnectionSettings>;

const modelTargetSchema = z
  .object({ type: z.literal("model"), connectionId: z.string().min(1), modelId: z.string().min(1) })
  .strict();

const executionTargetSchema = z.discriminatedUnion("type", [
  modelTargetSchema,
  z.object({ type: z.literal("agent"), runtimeKind: externalAgentKindSchema }).strict(),
]);

export const executionSourceSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("model"),
      provider: z.string().trim().min(1).max(128),
      model: z.string().trim().min(1).max(256),
    })
    .strict(),
  z.object({ type: z.literal("agent"), runtimeKind: externalAgentKindSchema }).strict(),
]);

export const routeFallbackPolicySchema: z.ZodType<RouteFallbackPolicy> = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("strict") }).strict(),
  z.object({ mode: z.literal("ordered_chain"), chain: z.array(executionTargetSchema) }).strict(),
]);

export const aiDefaultsSchema = z
  .object({
    defaultTarget: executionTargetSchema.nullable().default(null),
    writing: executionTargetSchema.nullable().default(null),
    agent: executionTargetSchema.nullable().default(null),
    visualUnderstanding: executionTargetSchema.nullable().default(null),
    translation: executionTargetSchema.nullable().default(null),
    imageGeneration: executionTargetSchema.nullable().default(null),
    videoGeneration: executionTargetSchema.nullable().default(null),
    fallbackPolicy: routeFallbackPolicySchema.default({ mode: "strict" }),
  })
  .strict() satisfies z.ZodType<AiRoutingDefaults>;

export interface ResolvedAiModelTarget {
  type: "model";
  connection: AiConnectionSettings;
  model: AiModelDefinition;
}

export function aiConnectionSecretKey(connectionId: string) {
  return `integrations.ai.connections.${connectionId}.api-key`;
}

export type ResolvedAiTaskTarget = ResolvedAiModelTarget | Extract<TaskTarget, { type: "agent" }>;
