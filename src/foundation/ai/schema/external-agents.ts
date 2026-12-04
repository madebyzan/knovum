import { z } from "zod";

import type { ExternalAgentDescriptor } from "../../../shared/contracts/generated/ai/ExternalAgentDescriptor";
import type { ExternalAgentInstallation } from "../../../shared/contracts/generated/ai/ExternalAgentInstallation";
import type { ExternalAgentSettings } from "../../../shared/contracts/generated/ai/ExternalAgentSettings";
import { externalAgentKinds } from "../../../shared/contracts/generated/core/contract-values";

export const externalAgentKindSchema = z.enum(externalAgentKinds);

export const externalAgentInstallationSchema: z.ZodType<ExternalAgentInstallation> = z
  .object({
    kind: externalAgentKindSchema,
    detected: z.boolean(),
    executablePath: z.string().nullable(),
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
    enabled: z.literal(true),
  })
  .strict();
