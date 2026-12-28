import { z } from "zod";

import { aiModelKindSchema, aiProviderIdSchema } from "../../../foundation/ai/schema/models";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { ProviderConnectionProbe } from "../../../shared/contracts/generated/ai/ProviderConnectionProbe";
import type { ProviderDescriptor } from "../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { ProviderEndpointPreset } from "../../../shared/contracts/generated/ai/ProviderEndpointPreset";
import type { ProviderModelOption } from "../../../shared/contracts/generated/ai/ProviderModelOption";
import {
  textModelProtocols,
  textModelTraits,
} from "../../../shared/contracts/generated/core/contract-values";

const providerEndpointPresetSchema: z.ZodType<ProviderEndpointPreset> = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    baseUrl: z.url(),
  })
  .strict();

const providerDescriptorSchema: z.ZodType<ProviderDescriptor> = z
  .object({
    id: aiProviderIdSchema,
    displayName: z.string().min(1),
    logoUrl: z.url().nullable(),
    logoMonochrome: z.boolean(),
    defaultBaseUrl: z.union([z.literal(""), z.url()]),
    endpointPresets: z.array(providerEndpointPresetSchema),
    supportedModelKinds: z.array(aiModelKindSchema).min(1),
    textProtocol: z.enum(textModelProtocols).nullable(),
    isLocal: z.boolean(),
    isManaged: z.boolean(),
    supportsModelListing: z.boolean(),
  })
  .strict();

const providerModelOptionSchema: z.ZodType<ProviderModelOption> = z
  .object({
    id: z.string().min(1),
    displayName: z.string().min(1).optional(),
    kind: aiModelKindSchema.optional(),
    traits: z.array(z.enum(textModelTraits)).optional(),
  })
  .strict()
  .transform(({ id, displayName, kind, traits }): ProviderModelOption => ({
    id,
    ...(displayName !== undefined ? { displayName } : {}),
    ...(kind !== undefined ? { kind } : {}),
    ...(traits !== undefined ? { traits } : {}),
  }));

const providerConnectionProbeSchema = z
  .object({
    reachable: z.boolean(),
    latencyMs: z.coerce.number().int().min(0),
    modelCount: z.number().int().min(0),
  })
  .strict();

export type ConnectionProbeReceipt = z.infer<typeof providerConnectionProbeSchema>;

export async function loadProviderDescriptors(): Promise<ProviderDescriptor[]> {
  return z
    .array(providerDescriptorSchema)
    .parse(await invokeCommand<ProviderDescriptor[]>("plugin:ai|list_provider_descriptors"));
}

export async function fetchProviderModels(connectionId: string): Promise<ProviderModelOption[]> {
  return z
    .array(providerModelOptionSchema)
    .parse(await invokeCommand<ProviderModelOption[]>("plugin:ai|fetch_provider_models", { connectionId }));
}

export async function probeProviderConnection(connectionId: string): Promise<ConnectionProbeReceipt> {
  return providerConnectionProbeSchema.parse(
    await invokeCommand<ProviderConnectionProbe>("plugin:ai|probe_provider_connection", { connectionId }),
  );
}

export async function detectLocalOllamaModels(): Promise<string[]> {
  return z
    .array(z.string().min(1))
    .parse(await invokeCommand<string[]>("plugin:ai|detect_local_ollama_models"));
}

export function resolveProviderDescriptor(
  providers: readonly ProviderDescriptor[],
  providerId: ProviderDescriptor["id"],
): ProviderDescriptor {
  const exact = providers.find((candidate) => candidate.id === providerId);
  if (exact) return exact;
  return {
    id: providerId,
    displayName: providerId,
    logoUrl: null,
    logoMonochrome: false,
    defaultBaseUrl: "",
    endpointPresets: [],
    supportedModelKinds: ["text"],
    textProtocol: "openai_chat",
    isLocal: false,
    isManaged: false,
    supportsModelListing: true,
  };
}
