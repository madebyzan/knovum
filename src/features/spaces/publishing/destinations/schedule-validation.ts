import type { PublishDispatchPayload } from "../../../../shared/contracts/generated/spaces/PublishDispatchPayload";
import type { PlatformDestinationSpec } from "./destination-spec";

export interface ScheduleConstraintIssue {
  id: string;
  severity: "error" | "warning";
  code: "schedule-not-supported" | "schedule-x-thread-unsupported" | "schedule-too-soon" | "schedule-too-far";
  params: Record<string, string | number>;
}

export function collectScheduleIssues(
  spec: PlatformDestinationSpec,
  payload: PublishDispatchPayload,
): ScheduleConstraintIssue[] {
  if (!payload.scheduledAt) return [];
  const constraint = spec.scheduleConstraint;
  if (!constraint) {
    return [
      { id: "schedule-not-supported", severity: "warning", code: "schedule-not-supported", params: {} },
    ];
  }
  if (constraint.singlePostOnly && payload.threadItems.length > 1) {
    return [
      {
        id: "schedule-x-thread-unsupported",
        severity: "warning",
        code: "schedule-x-thread-unsupported",
        params: {},
      },
    ];
  }
  const now = Date.now();
  if (payload.scheduledAt < now + constraint.minAheadMinutes * 60_000) {
    return [
      {
        id: "schedule-too-soon",
        severity: "error",
        code: "schedule-too-soon",
        params: { minutes: constraint.minAheadMinutes },
      },
    ];
  }
  if (payload.scheduledAt > now + constraint.maxAheadDays * 86_400_000) {
    return [
      {
        id: "schedule-too-far",
        severity: "error",
        code: "schedule-too-far",
        params: { days: constraint.maxAheadDays },
      },
    ];
  }
  return [];
}
