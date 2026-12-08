import { z } from "zod";

import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { UsageReport } from "../../../shared/contracts/generated/ai/UsageReport";
import type { UsageReportRequest } from "../../../shared/contracts/generated/ai/UsageReportRequest";
import { usagePurposes } from "../../../shared/contracts/generated/core/contract-values";

const usagePurposeSchema = z.enum(usagePurposes);

const usageDaySchema = z
  .object({
    date: z.iso.date(),
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative(),
    requests: z.number().int().nonnegative(),
  })
  .strict();

const usageMetricsSchema = z
  .object({
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative(),
    requests: z.number().int().nonnegative(),
    activeDays: z.number().int().nonnegative(),
    peakDailyTokens: z.number().int().nonnegative(),
    currentStreakDays: z.number().int().nonnegative(),
    longestStreakDays: z.number().int().nonnegative(),
  })
  .strict();

const tokenUsageReportSchema: z.ZodType<UsageReport> = z
  .object({
    fromDate: z.iso.date(),
    toDate: z.iso.date(),
    metrics: usageMetricsSchema,
    activity: z.array(usageDaySchema),
    byPurpose: z.array(
      z
        .object({
          purpose: usagePurposeSchema,
          totalTokens: z.number().int().nonnegative(),
          requests: z.number().int().nonnegative(),
        })
        .strict(),
    ),
  })
  .strict();

export async function loadTokenUsageReport(fromDate: string, toDate: string) {
  const request: UsageReportRequest = { fromDate, toDate };
  const value = await invokeCommand<UsageReport>("plugin:ai|get_token_usage_report", { request });
  return tokenUsageReportSchema.parse(value);
}
