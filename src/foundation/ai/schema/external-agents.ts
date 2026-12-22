import { z } from "zod";

import type { ExternalAgentCapability } from "../../../shared/contracts/generated/ai/ExternalAgentCapability";
import type { ExternalAgentDescriptor } from "../../../shared/contracts/generated/ai/ExternalAgentDescriptor";
import type { ExternalAgentInstallation } from "../../../shared/contracts/generated/ai/ExternalAgentInstallation";
import type { ExternalAgentPermissionPolicy } from "../../../shared/contracts/generated/ai/ExternalAgentPermissionPolicy";
import type { ExternalAgentSettings } from "../../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { SandboxStatus } from "../../../shared/contracts/generated/ai/SandboxStatus";

const EXTERNAL_AGENT_KIND_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/u;

export const externalAgentKindSchema = z.string().regex(EXTERNAL_AGENT_KIND_PATTERN);

export const externalAgentCapabilitySchema: z.ZodType<ExternalAgentCapability> = z.enum([
  "image-generation",
  "video-generation",
]);

export const externalAgentPermissionPolicySchema: z.ZodType<ExternalAgentPermissionPolicy> = z.enum([
  "ask",
  "workspace_scoped",
  "read_only",
]);

export const sandboxStatusSchema: z.ZodType<SandboxStatus> = z.discriminatedUnion("status", [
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
    capabilities: z.array(externalAgentCapabilitySchema).default([]),
    permissionPolicy: externalAgentPermissionPolicySchema.default("ask"),
    downgradeOnUntrusted: z.boolean().default(true),
  })
  .strict();

export function createDefaultExternalAgentSettings(
  kind: ExternalAgentSettings["kind"],
  enabled = true,
): ExternalAgentSettings {
  return {
    kind,
    enabled,
    capabilities: [],
    permissionPolicy: "ask",
    downgradeOnUntrusted: true,
  };
}
