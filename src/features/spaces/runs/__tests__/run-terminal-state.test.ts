import { describe, expect, it } from "vitest";

import type { RunState } from "../../../../shared/contracts/generated/spaces/RunState";
import { isRunTerminal, RUN_TERMINAL_STATES } from "../run-terminal-state";

describe("run terminal states", () => {
  it("ends observation only on the states a Run can never leave", () => {
    expect([...RUN_TERMINAL_STATES].toSorted()).toEqual([
      "cancelled",
      "completed_with_errors",
      "failed",
      "succeeded",
    ]);
  });

  it("keeps observing a Run that can still advance", () => {
    const resumable: RunState[] = ["queued", "running", "waiting", "paused"];
    for (const state of resumable) expect(isRunTerminal(state)).toBe(false);
    for (const state of RUN_TERMINAL_STATES) expect(isRunTerminal(state)).toBe(true);
  });
});
