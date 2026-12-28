import type { AiModelDefinition } from "../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { ChatModelTrait } from "../../../../shared/contracts/generated/ai/ChatModelTrait";
import type { ModelKind } from "../../../../shared/contracts/generated/ai/ModelKind";
import type { ModelSpec } from "../../../../shared/contracts/generated/ai/ModelSpec";
import type { ProviderModelOption } from "../../../../shared/contracts/generated/ai/ProviderModelOption";
import { catalogModelShape } from "../models/capability-presentation";

export const MAX_SYNC_BATCH = 20;

interface ResolvedSyncedShape {
  readonly kind: ModelKind;
  readonly traits: ChatModelTrait[];
  readonly authoritative: boolean;
}

function resolveDeclaredOptionShape(
  option: ProviderModelOption,
  catalogTraits: readonly ChatModelTrait[],
  allowedKinds: readonly ModelKind[],
): ResolvedSyncedShape | "skip" | undefined {
  if (option.kind === undefined) return undefined;
  if (!allowedKinds.includes(option.kind)) return "skip";
  const traits = option.kind === "chat" ? [...new Set(option.traits ?? catalogTraits)] : [];
  return { kind: option.kind, traits, authoritative: true };
}

function resolveOptionShape(
  option: ProviderModelOption,
  spec: ModelSpec | undefined,
  allowedKinds: readonly ModelKind[],
): ResolvedSyncedShape | "skip" {
  const catalogShape = catalogModelShape(spec, allowedKinds);
  const declared = resolveDeclaredOptionShape(option, catalogShape?.traits ?? [], allowedKinds);
  if (declared !== undefined) return declared;
  if (spec?.provenance === "catalog" && !allowedKinds.includes(spec.kind)) return "skip";
  if (catalogShape) {
    return { kind: catalogShape.kind, traits: [...new Set(catalogShape.traits)], authoritative: true };
  }
  return { kind: allowedKinds[0] ?? "chat", traits: [], authoritative: false };
}

function sameTraits(left: readonly ChatModelTrait[], right: readonly ChatModelTrait[]): boolean {
  return left.length === right.length && left.every((trait, index) => trait === right[index]);
}

function reconcileExistingModel(
  existing: AiModelDefinition,
  option: ProviderModelOption,
  resolved: ResolvedSyncedShape,
): AiModelDefinition | undefined {
  if (!resolved.authoritative) return undefined;
  const nextName =
    option.displayName && existing.name === existing.model ? option.displayName : existing.name;
  const unchanged =
    existing.kind === resolved.kind &&
    sameTraits(existing.traits, resolved.traits) &&
    existing.name === nextName;
  if (unchanged) return undefined;
  return { ...existing, name: nextName, kind: resolved.kind, traits: resolved.traits };
}

export interface SyncedModelPlan {
  readonly additions: AiModelDefinition[];
  readonly updates: AiModelDefinition[];
  readonly skippedCount: number;
  readonly truncatedCount: number;
}

export function selectSyncCandidates(params: {
  remoteModels: readonly ProviderModelOption[];
  existingModels: readonly AiModelDefinition[];
  managed: boolean;
}): { candidates: ProviderModelOption[]; truncatedCount: number } {
  if (params.managed) {
    return { candidates: [...params.remoteModels], truncatedCount: 0 };
  }
  const existingIds = new Set(params.existingModels.map((item) => item.model));
  const additions = params.remoteModels.filter((item) => !existingIds.has(item.id));
  return {
    candidates: additions.slice(0, MAX_SYNC_BATCH),
    truncatedCount: Math.max(0, additions.length - MAX_SYNC_BATCH),
  };
}

export function planSyncedModels(params: {
  candidates: readonly ProviderModelOption[];
  specs: readonly (ModelSpec | undefined)[];
  existingModels: readonly AiModelDefinition[];
  allowedKinds: readonly ModelKind[];
  managed: boolean;
  truncatedCount: number;
}): SyncedModelPlan {
  const existingByModel = new Map(params.existingModels.map((item) => [item.model, item]));
  const additions: AiModelDefinition[] = [];
  const updates: AiModelDefinition[] = [];
  let skippedCount = 0;

  for (let index = 0; index < params.candidates.length; index++) {
    const option = params.candidates[index]!;
    const resolved = resolveOptionShape(option, params.specs[index], params.allowedKinds);
    if (resolved === "skip") {
      skippedCount++;
      continue;
    }

    const existing = existingByModel.get(option.id);
    if (!existing) {
      additions.push({
        id: crypto.randomUUID(),
        name: option.displayName ?? option.id,
        model: option.id,
        kind: resolved.kind,
        traits: resolved.traits,
      });
      continue;
    }

    if (params.managed) {
      const updated = reconcileExistingModel(existing, option, resolved);
      if (updated) updates.push(updated);
    }
  }

  return { additions, updates, skippedCount, truncatedCount: params.truncatedCount };
}
