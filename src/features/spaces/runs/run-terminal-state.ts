import type { RunState } from "../../../shared/contracts/generated/spaces/RunState";

/** Run states that end observation: no further Run update can arrive for them. */
export const RUN_TERMINAL_STATES: ReadonlySet<RunState> = new Set([
  "succeeded",
  "completed_with_errors",
  "failed",
  "cancelled",
]);

/** Whether a Run has reached one of its terminal states. */
export function isRunTerminal(state: RunState) {
  return RUN_TERMINAL_STATES.has(state);
}
