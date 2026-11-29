import { z } from "zod";

import {
  chatModelProtocols,
  imageInputModes,
  videoInputModes,
} from "../../shared/contracts/generated/contract-values";
import type { ModelSpec } from "../../shared/contracts/generated/ModelSpec";
import type { ProviderDescriptor } from "../../shared/contracts/generated/ProviderDescriptor";
import type { ProviderEndpointPreset } from "../../shared/contracts/generated/ProviderEndpointPreset";
import type { ProviderModelOption } from "../../shared/contracts/generated/ProviderModelOption";
import { invokeCommand } from "../ipc/invoke-command";
import { aiCapabilitySchema, aiProviderSchema } from "./schema/models";

const providerEndpointPresetSchema: z.ZodType<ProviderEndpointPreset> = z
  .object({ id: z.string().min(1), label: z.string().min(1), baseUrl: z.url() })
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

const providerModelOptionSchema = z
  .object({
    id: z.string().min(1),
    displayName: z.string().min(1).optional(),
  })
  .strict();

const imageModelSpecSchema = z
  .object({
    inputModes: z.array(z.enum(imageInputModes)),
    maxReferenceImages: z.number().int().min(0).max(255),
    maxBytesPerImage: z.number().int().nonnegative(),
    maxTotalReferenceBytes: z.number().int().nonnegative(),
    aspectRatios: z.array(z.string().min(1)),
  })
  .strict();

const videoModelSpecSchema = z
  .object({
    inputModes: z.array(z.enum(videoInputModes)),
    maxReferenceImages: z.number().int().min(0).max(255),
    supportedDurationsSeconds: z.array(z.number().int().positive()),
    aspectRatios: z.array(z.string().min(1)),
  })
  .strict();

const modelSpecSchema: z.ZodType<ModelSpec> = z
  .object({
    image: imageModelSpecSchema.nullable(),
    video: videoModelSpecSchema.nullable(),
  })
  .strict();

export async function loadProviderDescriptors(): Promise<ProviderDescriptor[]> {
  return z
    .array(providerDescriptorSchema)
    .parse(await invokeCommand<unknown>("plugin:ai|list_provider_descriptors"));
}

export async function fetchProviderModels(connectionId: string): Promise<ProviderModelOption[]> {
  const parsed = z
    .array(providerModelOptionSchema)
    .parse(await invokeCommand<unknown>("plugin:ai|fetch_provider_models", { connectionId }));
  return parsed.map(({ id, displayName }) => (displayName !== undefined ? { id, displayName } : { id }));
}

export async function fetchModelSpec(
  provider: ProviderDescriptor["id"],
  model: string,
): Promise<ModelSpec> {
  return modelSpecSchema.parse(
    await invokeCommand<unknown>("plugin:ai|get_model_spec", { provider, model }),
  );
}

export async function detectLocalOllamaModels(): Promise<string[]> {
  return z
    .array(z.string().min(1))
    .parse(await invokeCommand<unknown>("plugin:ai|detect_local_ollama_models"));
}

export function requireProvider(
  providers: readonly ProviderDescriptor[],
  providerKind: ProviderDescriptor["id"],
): ProviderDescriptor {
  const provider = providers.find((candidate) => candidate.id === providerKind);
  if (!provider) throw new Error(`Provider is not registered: ${providerKind}`);
  return provider;
}
