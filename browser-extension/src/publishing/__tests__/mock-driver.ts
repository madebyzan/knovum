import { vi } from "vitest";

import type { BrowserDriver } from "../drivers/driver-contract";

export function mockEvaluate(
  fn: (tabId: string, expr: string) => Promise<unknown>,
): BrowserDriver["evaluate"] {
  return vi.fn<(tabId: string, expr: string) => Promise<unknown>>(fn) as unknown as BrowserDriver["evaluate"];
}

export function createMockDriver(overrides: Partial<BrowserDriver> = {}): BrowserDriver {
  return {
    createTab: vi.fn<BrowserDriver["createTab"]>(async () => "tab-1"),
    getTab: vi.fn<BrowserDriver["getTab"]>(async () => ({
      id: "tab-1",
      url: "https://example.com/editor",
      title: "Editor",
    })),
    navigate: vi.fn<BrowserDriver["navigate"]>(async () => undefined),
    activateTab: vi.fn<BrowserDriver["activateTab"]>(async () => undefined),
    withFocus: (async (_tabId, fn) => fn()) as BrowserDriver["withFocus"],
    closeTab: vi.fn<BrowserDriver["closeTab"]>(async () => undefined),
    evaluate: mockEvaluate(async () => true),
    waitFor: vi.fn<() => Promise<unknown>>(async () => true) as unknown as BrowserDriver["waitFor"],
    setFiles: vi.fn<BrowserDriver["setFiles"]>(async () => undefined),
    insertText: vi.fn<BrowserDriver["insertText"]>(async () => undefined),
    typeLines: vi.fn<BrowserDriver["typeLines"]>(async () => undefined),
    pressKey: vi.fn<BrowserDriver["pressKey"]>(async () => undefined),
    typeDigits: vi.fn<BrowserDriver["typeDigits"]>(async () => undefined),
    dispatchEditCommand: vi.fn<BrowserDriver["dispatchEditCommand"]>(async () => undefined),
    click: vi.fn<BrowserDriver["click"]>(async () => true),
    hover: vi.fn<BrowserDriver["hover"]>(async () => true),
    fireMouseSeq: vi.fn<BrowserDriver["fireMouseSeq"]>(async () => true),
    writeHostClipboard: vi.fn<BrowserDriver["writeHostClipboard"]>(async () => true),
    restoreHostClipboard: vi.fn<BrowserDriver["restoreHostClipboard"]>(async () => undefined),
    captureScreenshot: vi.fn<BrowserDriver["captureScreenshot"]>(async () => "ZmFrZS1qcGVn"),
    detach: vi.fn<BrowserDriver["detach"]>(async () => undefined),
    ...overrides,
  };
}
