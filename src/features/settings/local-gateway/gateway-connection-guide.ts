import type { GatewayClientAuthMethod } from "../../../shared/contracts/generated/settings/GatewayClientAuthMethod";
import type { GatewayClientSurface } from "../../../shared/contracts/generated/settings/GatewayClientSurface";

export const GATEWAY_TOKEN_PLACEHOLDER = "YOUR_KNOVUM_TOKEN";
export const MCP_TRANSPORT_PROTOCOL = "Streamable HTTP";

export interface GatewayConnectionParameter {
  readonly key: "endpoint" | "baseUrl" | "transport" | "authHeader";
  readonly labelKey: string;
  readonly value: string;
}

export type LocalBridgeAuthMode = "bearer" | "pairing" | "none";

export interface LocalBridgeEndpointGuide {
  readonly id: "captures" | "search" | "spaces" | "space-structure" | "status" | "pair" | "health";
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly url: string;
  readonly auth: LocalBridgeAuthMode;
  readonly summaryKey: string;
  readonly sampleBody?: string | undefined;
  readonly annotatedBody?: string | undefined;
  readonly curlCommand: string;
}

export function buildMcpJsonConfig(mcpUrl: string, token: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        knovum: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2,
  );
}

export function buildMcpOAuthJsonConfig(mcpUrl: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        knovum: {
          url: mcpUrl,
        },
      },
    },
    null,
    2,
  );
}

export function buildConnectionParameters(
  surface: GatewayClientSurface,
  endpointUrl: string,
  token: string,
  authMethod: GatewayClientAuthMethod = "static_token",
): readonly GatewayConnectionParameter[] {
  const authHeader: GatewayConnectionParameter = {
    key: "authHeader",
    labelKey: "settings.localGateway.snippets.authHeaderLabel",
    value: `Authorization: Bearer ${token}`,
  };
  if (surface === "external_mcp") {
    const base: GatewayConnectionParameter[] = [
      {
        key: "endpoint",
        labelKey: "settings.localGateway.snippets.endpointLabel",
        value: endpointUrl,
      },
      {
        key: "transport",
        labelKey: "settings.localGateway.snippets.transportLabel",
        value: MCP_TRANSPORT_PROTOCOL,
      },
    ];
    return authMethod === "oauth" ? base : [...base, authHeader];
  }
  return [
    {
      key: "baseUrl",
      labelKey: "settings.localGateway.snippets.baseUrlLabel",
      value: endpointUrl,
    },
    authHeader,
  ];
}

export function buildLocalBridgeProbeCommand(bridgeUrl: string, token: string): string {
  return [`curl -sS ${bridgeUrl}/status \\`, `  -H "Authorization: Bearer ${token}"`].join("\n");
}

function buildBridgeCurl(options: {
  method: "GET" | "POST";
  url: string;
  auth: LocalBridgeAuthMode;
  token: string;
  body?: Record<string, unknown>;
}): string {
  const { method, url, auth, token, body } = options;
  const lines = [method === "GET" ? `curl -sS ${url}` : `curl -sS -X POST ${url}`];
  if (auth === "bearer") {
    lines.push(`  -H "Authorization: Bearer ${token}"`);
  }
  if (body) {
    lines.push(`  -H "Content-Type: application/json"`);
    lines.push(`  -d '${JSON.stringify(body)}'`);
  }
  return lines.join(" \\\n");
}

export function buildLocalBridgeEndpoints(
  bridgeUrl: string,
  token: string,
): readonly LocalBridgeEndpointGuide[] {
  const captureBody = {
    spaceId: null,
    sectionId: null,
    title: "Example Article",
    tags: ["research"],
    deduplicate: true,
    content: {
      type: "webpage",
      url: "https://example.com/article",
      pageTitle: "Example Article",
    },
  };
  const searchBody = {
    query: "Key excerpt or query",
    url: "https://example.com/article",
    limit: 5,
  };
  const pairBody = {
    code: "XXXX-XXXX",
  };

  const captureAnnotated = [
    "// JSON: application/json (webpage | selection | note | code | image via imageUrl)",
    "// Binary stream: image/*, video/*, audio/*, application/pdf raw body + ?spaceId=&sectionId=&title=&fileName=&tags=",
    "// Optional header: Idempotency-Key",
    "{",
    '  "spaceId": null, // omit -> Inbox',
    '  "sectionId": null, // optional target Section ID',
    '  "title": "Example Article",',
    '  "tags": ["research"],',
    '  "deduplicate": true,',
    '  "content": {',
    '    "type": "webpage", // webpage | selection | note | code | image',
    '    "url": "https://example.com/article",',
    '    "pageTitle": "Example Article"',
    "  }",
    "}",
  ].join("\n");

  const searchAnnotated = [
    "{",
    '  "query": "Key excerpt or query", // optional semantic + lexical query',
    '  "url": "https://example.com/article", // optional URL dedup check',
    '  "title": "Example Article", // optional page title context',
    '  "limit": 5 // optional, 1..20',
    "}",
  ].join("\n");

  return [
    {
      id: "captures",
      method: "POST",
      path: "/captures",
      url: `${bridgeUrl}/captures`,
      auth: "bearer",
      summaryKey: "settings.localGateway.snippets.endpoints.capturesSummary",
      sampleBody: JSON.stringify(captureBody, null, 2),
      annotatedBody: captureAnnotated,
      curlCommand: buildBridgeCurl({
        method: "POST",
        url: `${bridgeUrl}/captures`,
        auth: "bearer",
        token,
        body: captureBody,
      }),
    },
    {
      id: "search",
      method: "POST",
      path: "/search",
      url: `${bridgeUrl}/search`,
      auth: "bearer",
      summaryKey: "settings.localGateway.snippets.endpoints.searchSummary",
      sampleBody: JSON.stringify(searchBody, null, 2),
      annotatedBody: searchAnnotated,
      curlCommand: buildBridgeCurl({
        method: "POST",
        url: `${bridgeUrl}/search`,
        auth: "bearer",
        token,
        body: searchBody,
      }),
    },
    {
      id: "spaces",
      method: "GET",
      path: "/spaces",
      url: `${bridgeUrl}/spaces`,
      auth: "bearer",
      summaryKey: "settings.localGateway.snippets.endpoints.spacesSummary",
      curlCommand: buildBridgeCurl({ method: "GET", url: `${bridgeUrl}/spaces`, auth: "bearer", token }),
    },
    {
      id: "space-structure",
      method: "GET",
      path: "/spaces/{spaceId}/structure",
      url: `${bridgeUrl}/spaces/{spaceId}/structure`,
      auth: "bearer",
      summaryKey: "settings.localGateway.snippets.endpoints.spaceStructureSummary",
      curlCommand: buildBridgeCurl({
        method: "GET",
        url: `${bridgeUrl}/spaces/{spaceId}/structure`,
        auth: "bearer",
        token,
      }),
    },
    {
      id: "status",
      method: "GET",
      path: "/status",
      url: `${bridgeUrl}/status`,
      auth: "bearer",
      summaryKey: "settings.localGateway.snippets.endpoints.statusSummary",
      curlCommand: buildBridgeCurl({ method: "GET", url: `${bridgeUrl}/status`, auth: "bearer", token }),
    },
    {
      id: "pair",
      method: "POST",
      path: "/pair",
      url: `${bridgeUrl}/pair`,
      auth: "pairing",
      summaryKey: "settings.localGateway.snippets.endpoints.pairSummary",
      sampleBody: JSON.stringify(pairBody, null, 2),
      curlCommand: buildBridgeCurl({
        method: "POST",
        url: `${bridgeUrl}/pair`,
        auth: "pairing",
        token,
        body: pairBody,
      }),
    },
    {
      id: "health",
      method: "GET",
      path: "/health",
      url: `${bridgeUrl}/health`,
      auth: "none",
      summaryKey: "settings.localGateway.snippets.endpoints.healthSummary",
      curlCommand: buildBridgeCurl({ method: "GET", url: `${bridgeUrl}/health`, auth: "none", token }),
    },
  ];
}
