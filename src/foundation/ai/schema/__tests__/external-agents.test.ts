import { describe, expect, it } from "vitest";

import {
  externalAgentInstallationSchema,
  externalAgentKindSchema,
  externalAgentSettingsSchema,
} from "../external-agents";

describe("agent-models schema", () => {
  it("validates supported and remote-catalog agent kinds", () => {
    expect(externalAgentKindSchema.parse("codex")).toBe("codex");
    expect(externalAgentKindSchema.parse("claude_code")).toBe("claude_code");
    expect(externalAgentKindSchema.parse("gemini_cli")).toBe("gemini_cli");
    expect(externalAgentKindSchema.parse("qoder_cli")).toBe("qoder_cli");
    expect(externalAgentKindSchema.parse("antigravity")).toBe("antigravity");
    expect(externalAgentKindSchema.parse("hermes-v2")).toBe("hermes-v2");
    expect(() => externalAgentKindSchema.parse("")).toThrow(/invalid/i);
    expect(() => externalAgentKindSchema.parse("Invalid Space")).toThrow(/invalid/i);
    expect(() => externalAgentKindSchema.parse("../escape")).toThrow(/invalid/i);
  });

  it("validates agent installation payloads with sandbox status", () => {
    const valid = {
      kind: "claude_code",
      detected: true,
      executablePath: "/usr/local/bin/claude",
      sandboxStatus: { status: "enforced" as const, backend: "macos-seatbelt" },
    };
    expect(externalAgentInstallationSchema.parse(valid)).toEqual(valid);
  });

  it("represents a desktop installation without claiming an ACP executable exists", () => {
    const installed = {
      kind: "antigravity",
      detected: true,
      executablePath: null,
      sandboxStatus: { status: "unavailable" as const, reason: "sandbox-exec not found" },
    };
    expect(externalAgentInstallationSchema.parse(installed)).toEqual(installed);
  });

  it("rejects duplicate deliverables on desktop agent settings", () => {
    expect(() =>
      externalAgentSettingsSchema.parse({
        kind: "codex",
        enabled: true,
        deliverables: ["image", "image"],
        approvalMode: "workspace_auto",
      }),
    ).toThrow(/Duplicate desktop agent deliverable/u);
  });
});
