import { describe, expect, it } from "vitest";

import type { SpaceKnowledgeObjectPayload } from "../../nodes/node-payload";
import {
  extractKnowledgeObjectContent,
  knowledgeObjectAccent,
  knowledgeObjectStatusDotClass,
  knowledgeObjectTypeLabel,
  localizedKnowledgeFieldLabel,
} from "../object-presentation";
import { SYSTEM_OBJECT_TYPE_IDS } from "../object-types";

const t = (key: string) => key;

function makeObject(overrides: Partial<SpaceKnowledgeObjectPayload> = {}): SpaceKnowledgeObjectPayload {
  return {
    kind: "object",
    title: "Decision-1",
    objectTypeId: SYSTEM_OBJECT_TYPE_IDS.decision,
    status: "accepted",
    summary: "Short summary",
    properties: {
      decision: "Adopt barbell allocation across actuators and VLA.",
      owner: "Investment Committee",
    },
    ...overrides,
  };
}

describe("knowledge object canonical presentation", () => {
  it("extracts primary field, distinct summary, and non-duplicate extra properties", () => {
    const content = extractKnowledgeObjectContent(makeObject());
    expect(content).toEqual({
      primaryFieldKey: "decision",
      primaryText: "Adopt barbell allocation across actuators and VLA.",
      secondarySummary: "Short summary",
      extraProperties: [{ key: "owner", value: "Investment Committee" }],
    });
  });

  it("suppresses secondary summary when identical to or contained in primary statement", () => {
    const identical = extractKnowledgeObjectContent(
      makeObject({ summary: "Adopt barbell allocation across actuators and VLA." }),
    );
    expect(identical.secondarySummary).toBeUndefined();

    const substring = extractKnowledgeObjectContent(
      makeObject({ summary: "barbell allocation across actuators" }),
    );
    expect(substring.secondarySummary).toBeUndefined();
  });

  it("falls back to summary when primary schema property is absent", () => {
    const content = extractKnowledgeObjectContent(
      makeObject({
        objectTypeId: SYSTEM_OBJECT_TYPE_IDS.claim,
        summary: "VLA data flywheel drives valuation premium.",
        properties: {},
      }),
    );
    expect(content.primaryFieldKey).toBeUndefined();
    expect(content.primaryText).toBe("VLA data flywheel drives valuation premium.");
    expect(content.secondarySummary).toBeUndefined();
  });

  it("localizes system field labels while preserving custom field labels", () => {
    expect(
      localizedKnowledgeFieldLabel({ key: "owner", label: "Owner" }, SYSTEM_OBJECT_TYPE_IDS.decision, t),
    ).toBe("spaces.knowledge.fields.systemLabels.owner");

    expect(
      localizedKnowledgeFieldLabel({ key: "owner", label: "Custom Owner" }, "custom:portfolio-item", t),
    ).toBe("Custom Owner");
  });

  it("maps statuses and system types to semantic dots and accents", () => {
    expect(knowledgeObjectStatusDotClass("accepted")).toBe("bg-fg-success");
    expect(knowledgeObjectStatusDotClass("resolved")).toBe("bg-fg-success");
    expect(knowledgeObjectStatusDotClass("open")).toBe("bg-fg-warning");
    expect(knowledgeObjectStatusDotClass("contested")).toBe("bg-fg-warning");
    expect(knowledgeObjectStatusDotClass("invalidated")).toBe("bg-fg-danger");
    expect(knowledgeObjectStatusDotClass("draft")).toBe("bg-fg-tertiary");

    expect(knowledgeObjectTypeLabel(SYSTEM_OBJECT_TYPE_IDS.question, t)).toBe(
      "spaces.knowledgeObjectTypes.question",
    );
    expect(knowledgeObjectTypeLabel("custom:memo", t, "IC Memo")).toBe("IC Memo");
    expect(knowledgeObjectAccent(SYSTEM_OBJECT_TYPE_IDS.evidence).iconClass).toBe("text-content-green");
    expect(knowledgeObjectAccent("custom:memo").iconClass).toBe("text-fg-secondary");
  });
});
