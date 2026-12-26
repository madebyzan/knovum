import { z } from "zod";

import type { AgentApprovalMode } from "../../../shared/contracts/generated/ai/AgentApprovalMode";
import type { ArtifactDeliverable } from "../../../shared/contracts/generated/ai/ArtifactDeliverable";
import type { ExternalAgentDescriptor } from "../../../shared/contracts/generated/ai/ExternalAgentDescriptor";
import type { ExternalAgentInstallation } from "../../../shared/contracts/generated/ai/ExternalAgentInstallation";
import type { ExternalAgentSettings } from "../../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { SandboxStatus } from "../../../shared/contracts/generated/ai/SandboxStatus";
import {
  agentApprovalModes,
  artifactDeliverables,
} from "../../../shared/contracts/generated/core/contract-values";

const EXTERNAL_AGENT_KIND_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/u;

export const externalAgentKindSchema = z.string().regex(EXTERNAL_AGENT_KIND_PATTERN);

const artifactDeliverableSchema: z.ZodType<ArtifactDeliverable> = z.enum(artifactDeliverables);

export const agentApprovalModeSchema: z.ZodType<AgentApprovalMode> = z.enum(agentApprovalModes);

const sandboxStatusSchema: z.ZodType<SandboxStatus> = z.discriminatedUnion("status", [
  z.object({ status: z.literal("enforced"), backend: z.string().min(1) }).strict(),
  z.object({ status: z.literal("unavailable"), reason: z.string().min(1) }).strict(),
]);

export const externalAgentInstallationSchema: z.ZodType<ExternalAgentInstallation> = z
  .object({
    kind: externalAgentKindSchema,
    detected: z.boolean(),
    executablePath: z.string().nullable(),
    sandboxStatus: sandboxStatusSchema,
  })
  .strict();

export const externalAgentDescriptorSchema: z.ZodType<ExternalAgentDescriptor> = z
  .object({
    kind: externalAgentKindSchema,
    displayName: z.string().min(1),
    logoUrl: z.string().url().startsWith("https://").nullable(),
    logoMonochrome: z.boolean(),
    executableNames: z.array(z.string().min(1)).min(1),
    help: z
      .object({
        connection: z.enum(["executable_cli", "node_adapter", "standalone_server"]),
        documentationUrl: z.string().url().startsWith("https://"),
        setupUrl: z.string().url().startsWith("https://"),
      })
      .strict(),
  })
  .strict();

export const externalAgentSettingsSchema: z.ZodType<ExternalAgentSettings> = z
  .object({
    kind: externalAgentKindSchema,
    enabled: z.boolean(),
    deliverables: z.array(artifactDeliverableSchema).default([]),
    approvalMode: agentApprovalModeSchema.default("workspace_auto"),
  })
  .strict()
  .superRefine((agent, context) => {
    if (new Set(agent.deliverables).size !== agent.deliverables.length) {
      context.addIssue({
        code: "custom",
        path: ["deliverables"],
        message: "Duplicate desktop agent deliverable",
      });
    }
  });

export function createDefaultExternalAgentSettings(
  kind: ExternalAgentSettings["kind"],
  enabled = true,
): ExternalAgentSettings {
  return {
    kind,
    enabled,
    deliverables: [],
    approvalMode: "workspace_auto",
  };
}
