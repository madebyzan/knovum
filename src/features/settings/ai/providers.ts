import { z } from "zod";

import { aiCapabilitySchema, aiProviderSchema } from "../../../foundation/ai/schema/models";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { ProviderDescriptor } from "../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { ProviderEndpointPreset } from "../../../shared/contracts/generated/ai/ProviderEndpointPreset";
import type { ProviderModelOption } from "../../../shared/contracts/generated/ai/ProviderModelOption";
import { chatModelProtocols } from "../../../shared/contracts/generated/core/contract-values";

const providerEndpointPresetSchema: z.ZodType<ProviderEndpointPreset> = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    baseUrl: z.url(),
  })
  .strict();

const providerDescriptorSchema: z.ZodType<ProviderDescriptor> = z
  .object({
    id: aiProviderSchema,
    displayName: z.string().min(1),
    defaultBaseUrl: z.union([z.literal(""), z.url()]),
    endpointPresets: z.array(providerEndpointPresetSchema),
    capabilities: z.array(aiCapabilitySchema).min(1),
    builtinAgentProtocol: z.enum(chatModelProtocols).nullable(),
    supportsModelListing: z.boolean(),
  })
  .strict();

const providerModelOptionSchema: z.ZodType<ProviderModelOption> = z
  .object({
    id: z.string().min(1),
    displayName: z.string().min(1).optional(),
  })
  .strict()
  .transform(({ id, displayName }): ProviderModelOption =>
    displayName !== undefined ? { id, displayName } : { id },
  );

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

export async function detectLocalOllamaModels(): Promise<string[]> {
  return z
    .array(z.string().min(1))
    .parse(await invokeCommand<string[]>("plugin:ai|detect_local_ollama_models"));
}

export function requireProvider(
  providers: readonly ProviderDescriptor[],
  providerKind: ProviderDescriptor["id"],
): ProviderDescriptor {
  const provider = providers.find((candidate) => candidate.id === providerKind);
  if (!provider) throw new Error(`Provider is not registered: ${providerKind}`);
  return provider;
}
