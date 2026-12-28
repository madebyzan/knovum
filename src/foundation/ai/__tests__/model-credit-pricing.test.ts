import { describe, expect, it } from "vitest";

import type { ModelCreditPricing } from "../../../shared/contracts/generated/ai/ModelCreditPricing";
import {
  estimateMediaCredits,
  formatCompactCredits,
  summarizeTextCreditRate,
  summarizeMediaCreditRange,
} from "../model-credit-pricing";

const IMAGE_PRICING: ModelCreditPricing = {
  creditCostInputPer1M: 0,
  creditCostOutputPer1M: 0,
  creditCostPerRequest: 60,
  pricingTiers: [
    { resolution: "1K", quality: "medium", billingUnit: "per_request", creditCost: 60 },
    { resolution: "2K", quality: "high", billingUnit: "per_request", creditCost: 135 },
    { resolution: "4K", billingUnit: "per_request", creditCost: 165 },
  ],
};

const VIDEO_PRICING: ModelCreditPricing = {
  creditCostInputPer1M: 0,
  creditCostOutputPer1M: 0,
  creditCostPerRequest: 2_000,
  pricingTiers: [
    { resolution: "720p", audio: false, billingUnit: "per_second", creditCost: 300 },
    { resolution: "720p", audio: true, billingUnit: "per_second", creditCost: 400 },
    { resolution: "1080p", audio: true, billingUnit: "per_second", creditCost: 600 },
  ],
};

describe("model-credit-pricing", () => {
  it("returns undefined whenever pricing is absent (BYOK and Desktop Agents)", () => {
    expect(estimateMediaCredits(undefined, { resolution: "2K", quality: "high" })).toBeUndefined();
    expect(estimateMediaCredits(null, { resolution: "1080p", durationSeconds: 10 })).toBeUndefined();
    expect(summarizeMediaCreditRange(undefined)).toBeUndefined();
    expect(summarizeTextCreditRate(undefined)).toBeUndefined();
  });

  it("matches the most specific image tier and falls back to base request cost", () => {
    expect(estimateMediaCredits(IMAGE_PRICING, { resolution: "2K", quality: "high" })).toBe(135);
    expect(estimateMediaCredits(IMAGE_PRICING, { resolution: "4K", quality: "low" })).toBe(165);
    expect(estimateMediaCredits(IMAGE_PRICING, { resolution: "8K", quality: "max" })).toBe(60);
  });

  it("multiplies per-second video tiers by duration and audio option", () => {
    expect(
      estimateMediaCredits(VIDEO_PRICING, { resolution: "720p", audio: false, durationSeconds: 5 }),
    ).toBe(1_500);
    expect(
      estimateMediaCredits(VIDEO_PRICING, { resolution: "720p", audio: true, durationSeconds: 10 }),
    ).toBe(4_000);
    expect(
      estimateMediaCredits(VIDEO_PRICING, { resolution: "1080p", audio: true, durationSeconds: 15 }),
    ).toBe(9_000);
  });

  it("summarizes media ranges and compact text token rates", () => {
    expect(summarizeMediaCreditRange(VIDEO_PRICING)).toEqual({
      minCredits: 300,
      maxCredits: 600,
      billingUnit: "per_second",
    });
    expect(formatCompactCredits(350)).toBe("350");
    expect(formatCompactCredits(1_500)).toBe("1.5K");
    expect(formatCompactCredits(15_000)).toBe("15K");
    expect(
      summarizeTextCreditRate({
        creditCostInputPer1M: 1_500,
        creditCostOutputPer1M: 6_000,
        creditCostPerRequest: 0,
        pricingTiers: [],
      }),
    ).toEqual({
      compactLabel: "1.5K/6K",
      inputPer1M: 1_500,
      outputPer1M: 6_000,
    });
  });
});
