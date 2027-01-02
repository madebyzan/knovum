import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_GATEWAY_PORT,
  GATEWAY_STORAGE_KEY,
  buildGatewayBaseUrl,
  isNewerVersion,
  isValidGatewayPort,
  loadGatewayConfig,
  pairWithGateway,
} from "../client";

function installMockChromeStorage(initial: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(initial));
  const chromeMock = {
    storage: {
      local: {
        get: vi.fn<(key: string) => Promise<Record<string, unknown>>>(async (key) => ({
          [key]: store.get(key),
        })),
        set: vi.fn<(items: Record<string, unknown>) => Promise<void>>(async (items) => {
          for (const [k, v] of Object.entries(items)) store.set(k, v);
        }),
        remove: vi.fn<(key: string) => Promise<void>>(async (key) => {
          store.delete(key);
        }),
      },
    },
  };
  vi.stubGlobal("chrome", chromeMock);
  return { store, chromeMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("gateway client port & token validation", () => {
  it("accepts integer ports in 1024..65535 and rejects invalid ports", () => {
    expect(isValidGatewayPort(1024)).toBe(true);
    expect(isValidGatewayPort(DEFAULT_GATEWAY_PORT)).toBe(true);
    expect(isValidGatewayPort(65535)).toBe(true);

    for (const invalid of [0, -1, 80, 1023, 65536, 47821.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(isValidGatewayPort(invalid)).toBe(false);
      expect(() => buildGatewayBaseUrl(invalid)).toThrow(RangeError);
    }
    expect(buildGatewayBaseUrl(47821)).toBe("http://127.0.0.1:47821/api/v1");
  });

  it("rejects invalid port before fetching during pairWithGateway", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    installMockChromeStorage();

    const result = await pairWithGateway(80, "ABCD-1234");
    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects empty pairing token and passes AbortSignal timeout to fetch", async () => {
    const { store } = installMockChromeStorage();
    const fetchMock = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ token: "   " }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const emptyRes = await pairWithGateway(47821, "ABCD-1234");
    expect(emptyRes.ok).toBe(false);
    expect(store.has(GATEWAY_STORAGE_KEY)).toBe(false);
    const fetchInit = (fetchMock.mock.calls[0] as unknown[] | undefined)?.[1] as RequestInit | undefined;
    expect(fetchInit?.signal).toBeInstanceOf(AbortSignal);
  });

  it("clamps invalid stored port to DEFAULT_GATEWAY_PORT and rejects blank stored token", async () => {
    installMockChromeStorage({
      [GATEWAY_STORAGE_KEY]: { gatewayPort: 80, token: "valid-token", clientName: "Desktop" },
    });
    expect(await loadGatewayConfig()).toEqual({
      gatewayPort: DEFAULT_GATEWAY_PORT,
      token: "valid-token",
      clientName: "Desktop",
    });

    installMockChromeStorage({
      [GATEWAY_STORAGE_KEY]: { gatewayPort: 47821, token: "   " },
    });
    expect(await loadGatewayConfig()).toBeNull();
  });

  it("compares stable and prerelease semver versions accurately", () => {
    expect(isNewerVersion("0.6.3", "0.6.2")).toBe(true);
    expect(isNewerVersion("0.6.2", "0.6.2")).toBe(false);
    expect(isNewerVersion("0.6.1", "0.6.2")).toBe(false);
    expect(isNewerVersion("1.0.0", "1.0.0-beta.5")).toBe(true);
    expect(isNewerVersion("1.0.0-beta.6", "1.0.0-beta.5")).toBe(true);
    expect(isNewerVersion("1.0.0-beta.5", "1.0.0")).toBe(false);
    expect(isNewerVersion("invalid", "0.6.2")).toBe(false);
  });
});
