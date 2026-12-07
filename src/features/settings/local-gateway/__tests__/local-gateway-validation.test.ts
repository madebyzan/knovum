import { describe, expect, it } from "vitest";

import {
  buildGatewayEndpoints,
  DEFAULT_GATEWAY_PORT,
  MAX_EXTENSION_IDS,
  validateClientName,
  validateExtensionId,
  validateGatewayPort,
  validateSpaceScope,
} from "../local-gateway-validation";

describe("local-gateway-validation", () => {
  it("builds loopback endpoints from the configured port", () => {
    expect(buildGatewayEndpoints(DEFAULT_GATEWAY_PORT)).toEqual({
      mcpUrl: `http://127.0.0.1:${DEFAULT_GATEWAY_PORT}/mcp`,
      bridgeUrl: `http://127.0.0.1:${DEFAULT_GATEWAY_PORT}/api/v1`,
    });
  });

  it("validates unprivileged ports and rejects invalid or out-of-range ports", () => {
    expect(validateGatewayPort("47821")).toEqual({ valid: true, port: 47821 });
    expect(validateGatewayPort("80")).toEqual({
      valid: false,
      errorKey: "settings.localGateway.validation.portRange",
    });
    expect(validateGatewayPort("70000")).toEqual({
      valid: false,
      errorKey: "settings.localGateway.validation.portRange",
    });
    expect(validateGatewayPort("abc")).toEqual({
      valid: false,
      errorKey: "settings.localGateway.validation.portInvalid",
    });
  });

  it("validates extension IDs for format, duplicates, and list limit", () => {
    expect(validateExtensionId("knovum-ext_1.0@local", [])).toEqual({
      valid: true,
      id: "knovum-ext_1.0@local",
    });
    expect(validateExtensionId("chrome-extension://abc", [])).toEqual({
      valid: false,
      errorKey: "settings.localGateway.validation.extensionIdInvalid",
    });
    expect(validateExtensionId("EXT-1", ["ext-1"])).toEqual({
      valid: false,
      errorKey: "settings.localGateway.validation.extensionIdDuplicate",
    });
    const full = Array.from({ length: MAX_EXTENSION_IDS }, (_, index) => `ext-${index}`);
    expect(validateExtensionId("ext-extra", full)).toEqual({
      valid: false,
      errorKey: "settings.localGateway.validation.extensionIdLimit",
    });
  });

  it("validates client name and space scope", () => {
    expect(validateClientName("Cursor")).toBeUndefined();
    expect(validateClientName("   ")).toBe("settings.localGateway.validation.nameRequired");
    expect(validateClientName("a".repeat(81))).toBe("settings.localGateway.validation.nameTooLong");
    expect(validateSpaceScope(null)).toBeUndefined();
    expect(validateSpaceScope(["space-1"])).toBeUndefined();
    expect(validateSpaceScope([])).toBe("settings.localGateway.validation.spaceScopeRequired");
  });
});
