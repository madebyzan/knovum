import { describe, expect, it } from "vitest";

import { assertNever } from "../exhaustive";
import type { StrictOmit } from "../strict-omit";

describe("assertNever", () => {
  it("throws a descriptive error with context when an unexpected value reaches runtime", () => {
    expect(() => assertNever("unexpected" as never, "TestUnion")).toThrow(
      "Unhandled discriminated union member (TestUnion): unexpected",
    );
  });

  it("throws without parentheses when context is omitted", () => {
    expect(() => assertNever(42 as never)).toThrow("Unhandled discriminated union member: 42");
  });
});

describe("StrictOmit", () => {
  it("preserves remaining properties when omitting valid keys", () => {
    interface SampleRecord {
      id: string;
      label: string;
      count: number;
    }

    const draft: StrictOmit<SampleRecord, "id"> = { label: "alpha", count: 1 };
    expect(draft).toEqual({ label: "alpha", count: 1 });
  });
});
