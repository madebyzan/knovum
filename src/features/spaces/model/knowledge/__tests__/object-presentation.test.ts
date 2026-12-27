import { describe, expect, it } from "vitest";

import type { SpaceKnowledgeObjectPayload } from "../../nodes/node-payload";
import {
  extractKnowledgeObjectContent,
  knowledgeObjectAccent,
  knowledgeObjectStatusVariant,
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

  it("maps statuses and system types to semantic variants and accents", () => {
    expect(knowledgeObjectStatusVariant("accepted")).toBe("success");
    expect(knowledgeObjectStatusVariant("resolved")).toBe("success");
    expect(knowledgeObjectStatusVariant("open")).toBe("warning");
    expect(knowledgeObjectStatusVariant("contested")).toBe("warning");
    expect(knowledgeObjectStatusVariant("invalidated")).toBe("danger");
    expect(knowledgeObjectStatusVariant("draft")).toBe("neutral");

    expect(knowledgeObjectTypeLabel(SYSTEM_OBJECT_TYPE_IDS.question, t)).toBe(
      "spaces.knowledgeObjectTypes.question",
    );
    expect(knowledgeObjectTypeLabel("custom:memo", t, "IC Memo")).toBe("IC Memo");
    expect(knowledgeObjectAccent(SYSTEM_OBJECT_TYPE_IDS.evidence).barClass).toBe("bg-content-green");
    expect(knowledgeObjectAccent("custom:memo").barClass).toBe("bg-stroke-strong");
  });
});
