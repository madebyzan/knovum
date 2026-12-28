import { maxBy } from "es-toolkit";

import type { MediaBillingUnit } from "../../shared/contracts/generated/ai/MediaBillingUnit";
import type { MediaPricingTier } from "../../shared/contracts/generated/ai/MediaPricingTier";
import type { ModelCreditPricing } from "../../shared/contracts/generated/ai/ModelCreditPricing";

export interface MediaCreditEstimateQuery {
  readonly resolution?: string | undefined;
  readonly quality?: string | undefined;
  readonly durationSeconds?: number | undefined;
  readonly audio?: boolean | undefined;
  readonly count?: number | undefined;
}

export interface MediaCreditRangeSummary {
  readonly minCredits: number;
  readonly maxCredits: number;
  readonly billingUnit: MediaBillingUnit;
}

export interface TextCreditRateSummary {
  readonly compactLabel: string;
  readonly inputPer1M: number;
  readonly outputPer1M: number;
}

function tierMatchesQuery(tier: MediaPricingTier, query: MediaCreditEstimateQuery): boolean {
  if (tier.resolution !== undefined && tier.resolution !== query.resolution) return false;
  if (tier.quality !== undefined && tier.quality !== query.quality) return false;
  if (tier.durationSeconds !== undefined && tier.durationSeconds !== query.durationSeconds) {
    return false;
  }
  if (tier.audio !== undefined && tier.audio !== query.audio) return false;
  return true;
}

function tierSpecificity(tier: MediaPricingTier): number {
  let score = 0;
  if (tier.resolution !== undefined) score += 1;
  if (tier.quality !== undefined) score += 1;
  if (tier.durationSeconds !== undefined) score += 1;
  if (tier.audio !== undefined) score += 1;
  return score;
}

function matchBestPricingTier(
  tiers: readonly MediaPricingTier[],
  query: MediaCreditEstimateQuery,
): MediaPricingTier | undefined {
  return maxBy(
    tiers.filter((tier) => tierMatchesQuery(tier, query)),
    tierSpecificity,
  );
}

/**
 * Estimates Knovum Cloud retail credits for an image or video generation request.
 * Returns `undefined` whenever `pricing` is absent (BYOK models and Desktop Agents).
 */
export function estimateMediaCredits(
  pricing: ModelCreditPricing | null | undefined,
  query: MediaCreditEstimateQuery,
): number | undefined {
  if (!pricing) return undefined;
  const count = Math.max(1, Math.trunc(query.count ?? 1));
  const best = matchBestPricingTier(pricing.pricingTiers, query);
  if (best) {
    const multiplier =
      best.billingUnit === "per_second" ? Math.max(1, Math.trunc(query.durationSeconds ?? 1)) * count : count;
    return Math.max(1, best.creditCost * multiplier);
  }
  return pricing.creditCostPerRequest > 0 ? pricing.creditCostPerRequest * count : undefined;
}

/** Summarizes the credit rate range of a managed media model for inspection views. */
export function summarizeMediaCreditRange(
  pricing: ModelCreditPricing | null | undefined,
): MediaCreditRangeSummary | undefined {
  if (!pricing) return undefined;
  if (pricing.pricingTiers.length === 0) {
    return pricing.creditCostPerRequest > 0
      ? {
          minCredits: pricing.creditCostPerRequest,
          maxCredits: pricing.creditCostPerRequest,
          billingUnit: "per_request",
        }
      : undefined;
  }
  let minCredits = Number.POSITIVE_INFINITY;
  let maxCredits = 0;
  for (const tier of pricing.pricingTiers) {
    if (tier.creditCost < minCredits) minCredits = tier.creditCost;
    if (tier.creditCost > maxCredits) maxCredits = tier.creditCost;
  }
  if (!Number.isFinite(minCredits)) return undefined;
  const billingUnit: MediaBillingUnit = pricing.pricingTiers.every(
    (tier) => tier.billingUnit === "per_second",
  )
    ? "per_second"
    : "per_request";
  return { minCredits, maxCredits, billingUnit };
}

export function formatCompactCredits(credits: number): string {
  if (credits >= 1_000_000) {
    const value = credits / 1_000_000;
    return `${Number.isInteger(value) ? value : value.toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (credits >= 1_000) {
    const value = credits / 1_000;
    return `${Number.isInteger(value) ? value : value.toFixed(1).replace(/\.0$/, "")}K`;
  }
  return String(credits);
}

/** Summarizes per-1M token input/output credit rates for managed Knovum Cloud text models. */
export function summarizeTextCreditRate(
  pricing: ModelCreditPricing | null | undefined,
): TextCreditRateSummary | undefined {
  if (!pricing) return undefined;
  if (pricing.creditCostInputPer1M <= 0 && pricing.creditCostOutputPer1M <= 0) return undefined;
  return {
    compactLabel: `${formatCompactCredits(pricing.creditCostInputPer1M)}/${formatCompactCredits(pricing.creditCostOutputPer1M)}`,
    inputPer1M: pricing.creditCostInputPer1M,
    outputPer1M: pricing.creditCostOutputPer1M,
  };
}
