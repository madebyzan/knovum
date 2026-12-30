import { describe, expect, it } from "vitest";

import {
  buildConnectionParameters,
  buildLocalBridgeEndpoints,
  buildLocalBridgeProbeCommand,
  buildMcpJsonConfig,
  MCP_TRANSPORT_PROTOCOL,
} from "../gateway-connection-guide";

describe("gateway-connection-guide", () => {
  const mcpUrl = "http://127.0.0.1:47821/mcp";
  const bridgeUrl = "http://127.0.0.1:47821/api/v1";
  const token = "knv_gw_testtoken123";

  it("builds standard mcp.json configuration with Bearer authorization", () => {
    const snippet = buildMcpJsonConfig(mcpUrl, token);
    const parsed = JSON.parse(snippet) as {
      mcpServers: { knovum: { url: string; headers: { Authorization: string } } };
    };
    expect(parsed.mcpServers.knovum.url).toBe(mcpUrl);
    expect(parsed.mcpServers.knovum.headers.Authorization).toBe(`Bearer ${token}`);
  });

  it("builds standard connection parameters for External MCP clients", () => {
    expect(buildConnectionParameters("external_mcp", mcpUrl, token)).toEqual([
      {
        key: "endpoint",
        labelKey: "settings.localGateway.snippets.endpointLabel",
        value: mcpUrl,
      },
      {
        key: "transport",
        labelKey: "settings.localGateway.snippets.transportLabel",
        value: MCP_TRANSPORT_PROTOCOL,
      },
      {
        key: "authHeader",
        labelKey: "settings.localGateway.snippets.authHeaderLabel",
        value: `Authorization: Bearer ${token}`,
      },
    ]);
  });

  it("builds connection parameters and curl probe for Local Bridge clients", () => {
    const params = buildConnectionParameters("local_bridge", bridgeUrl, token);
    expect(params).toHaveLength(2);
    expect(params[0]?.value).toBe(bridgeUrl);
    expect(params[1]?.value).toBe(`Authorization: Bearer ${token}`);

    const command = buildLocalBridgeProbeCommand(bridgeUrl, token);
    expect(command).toContain(`${bridgeUrl}/status`);
    expect(command).toContain(`Authorization: Bearer ${token}`);
  });

  it("builds complete Local Bridge v1 endpoint reference with valid sample JSON and curl commands", () => {
    const endpoints = buildLocalBridgeEndpoints(bridgeUrl, token);
    expect(endpoints.map((endpoint) => `${endpoint.method} ${endpoint.path}`)).toEqual([
      "POST /captures",
      "POST /search",
      "GET /spaces",
      "GET /spaces/{spaceId}/structure",
      "GET /status",
      "POST /pair",
      "GET /health",
    ]);

    const capture = endpoints[0]!;
    expect(capture.auth).toBe("bearer");
    expect(capture.curlCommand).toContain(`Authorization: Bearer ${token}`);
    expect(capture.curlCommand).toContain(`${bridgeUrl}/captures`);
    const parsedCapture = JSON.parse(capture.sampleBody!) as { content: { type: string } };
    expect(parsedCapture.content.type).toBe("webpage");

    const health = endpoints.find((endpoint) => endpoint.id === "health")!;
    expect(health.auth).toBe("none");
    expect(health.curlCommand).not.toContain("Authorization:");
  });
});
