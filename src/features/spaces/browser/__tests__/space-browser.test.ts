import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import {
  normalizeBrowserZoom,
  readOriginZoom,
  readPersistedSpaceBrowserTabs,
  writeOriginZoom,
  writePersistedSpaceBrowserTabs,
} from "../browser-preferences";
import {
  browserTabLabelFromUrl,
  formatCompactBrowserUrl,
  looksLikeBrowserUrl,
  normalizeBrowserInput,
} from "../browser-url";
import { resolvePlatformIdFromUrl } from "../../publishing/destinations/catalog";
import SpaceBrowserToolbar from "../presentation/SpaceBrowserToolbar.vue";

const i18n = createI18n({
  legacy: false,
  locale: "zh-CN",
  missingWarn: false,
  fallbackWarn: false,
  messages: {
    "zh-CN": {
      common: { back: "返回", more: "更多", clearSearch: "清空" },
      spaces: {
        browser: {
            forward: "前进",
            reload: "刷新",
            stopLoading: "停止加载",
            mobileSite: "移动端视图",
            urlPlaceholder: "输入网址或搜索",
            zoomReset: "重置缩放",
            deviceToolbar: "设备模拟",
            openExternal: "外部打开",
            copyUrl: "复制网址",
        },
      },
    },
  },
});

describe("browser-url", () => {
  it("normalizes local dev URLs, single-label host:port, bare domains, explicit URLs, and search queries consistently", () => {
    expect(normalizeBrowserInput("localhost:3000/app")).toBe("http://localhost:3000/app");
    expect(normalizeBrowserInput("intranet:8080/dashboard")).toBe("http://intranet:8080/dashboard");
    expect(normalizeBrowserInput("studio:3000")).toBe("http://studio:3000");
    expect(normalizeBrowserInput("127.0.0.1:8080")).toBe("http://127.0.0.1:8080");
    expect(normalizeBrowserInput("192.168.1.10:5173")).toBe("http://192.168.1.10:5173");
    expect(normalizeBrowserInput("baidu.com")).toBe("https://baidu.com");
    expect(normalizeBrowserInput("https://github.com/tauri-apps/tauri")).toBe(
      "https://github.com/tauri-apps/tauri",
    );
    expect(normalizeBrowserInput("tauri webview")).toBe("https://www.bing.com/search?q=tauri%20webview");
  });

  it("classifies URLs and formats compact labels", () => {
    expect(looksLikeBrowserUrl("localhost:5173")).toBe(true);
    expect(looksLikeBrowserUrl("intranet:8080")).toBe(true);
    expect(looksLikeBrowserUrl("github.com")).toBe(true);
    expect(looksLikeBrowserUrl("hello world")).toBe(false);
    expect(looksLikeBrowserUrl("v1.0")).toBe(false);
    expect(looksLikeBrowserUrl("...")).toBe(false);
    expect(looksLikeBrowserUrl("999.999.999.999")).toBe(false);
    expect(looksLikeBrowserUrl("localhost:99999")).toBe(false);
    expect(looksLikeBrowserUrl("ftp://example.com")).toBe(false);
    expect(looksLikeBrowserUrl("javascript:alert(1)")).toBe(false);
    expect(normalizeBrowserInput("v1.0")).toBe("https://www.bing.com/search?q=v1.0");
    expect(normalizeBrowserInput("ftp://example.com")).toBe(
      "https://www.bing.com/search?q=ftp%3A%2F%2Fexample.com",
    );
    expect(formatCompactBrowserUrl("https://www.baidu.com/")).toBe("baidu.com");
    expect(formatCompactBrowserUrl("http://localhost:3000/docs?a=1#top")).toBe("localhost:3000/docs?a=1#top");
    expect(browserTabLabelFromUrl("https://www.github.com/org")).toBe("github.com");
  });

  it("derives known platform marks strictly from the current URL host", () => {
    expect(resolvePlatformIdFromUrl("https://member.bilibili.com/platform/home")).toBe("bilibili");
    expect(resolvePlatformIdFromUrl("https://www.bilibili.com/video/BV1xx")).toBe("bilibili");
    expect(resolvePlatformIdFromUrl("https://mp.weixin.qq.com/")).toBe("wechat_official");
    expect(resolvePlatformIdFromUrl("https://channels.weixin.qq.com/platform")).toBe("wechat_channels");
    expect(resolvePlatformIdFromUrl("https://www.qq.com/")).toBeUndefined();
    expect(resolvePlatformIdFromUrl("https://www.baidu.com/")).toBeUndefined();
  });
});

describe("browser-preferences", () => {
  beforeEach(() => localStorage.clear());

  it("persists per-origin zoom clamped to valid bounds and removes default 100%", () => {
    expect(normalizeBrowserZoom(0.1)).toBe(0.25);
    expect(normalizeBrowserZoom(3.5)).toBe(2);
    writeOriginZoom("https://github.com/madebyzan/knovum", 0.8);
    expect(readOriginZoom("https://github.com/other/repo")).toBe(0.8);
    expect(readOriginZoom("https://example.com/")).toBeUndefined();
    writeOriginZoom("https://github.com/madebyzan/knovum", 0.1);
    expect(readOriginZoom("https://github.com/")).toBe(0.25);
    writeOriginZoom("https://github.com/", 1);
    expect(readOriginZoom("https://github.com/")).toBeUndefined();
  });

  it("persists and restores browser tabs isolated per space", () => {
    writePersistedSpaceBrowserTabs("space-a", [
      { id: "web-1", url: "https://github.com/madebyzan/knovum", title: "Knovum", userAgent: "desktop" },
    ]);
    writePersistedSpaceBrowserTabs("space-b", [
      { id: "web-2", url: "https://x.com/home", title: "X", platformId: "x", userAgent: "mobile" },
    ]);
    expect(readPersistedSpaceBrowserTabs("space-a")).toEqual([
      {
        id: "web-1",
        url: "https://github.com/madebyzan/knovum",
        title: "Knovum",
        platformId: undefined,
        userAgent: "desktop",
      },
    ]);
    expect(readPersistedSpaceBrowserTabs("space-b")).toEqual([
      { id: "web-2", url: "https://x.com/home", title: "X", platformId: "x", userAgent: "mobile" },
    ]);
    writePersistedSpaceBrowserTabs("space-a", []);
    expect(readPersistedSpaceBrowserTabs("space-a")).toEqual([]);
  });
});

describe("SpaceBrowserToolbar", () => {
  it("submits address on Enter, ignores IME composition Enter, hides submit until edited, and keeps draft on submit blur", async () => {
    const wrapper = mount(SpaceBrowserToolbar, {
      props: {
        url: "https://www.baidu.com/",
        loading: false,
        zoom: 1,
        deviceBarOpen: false,
        canGoBack: false,
        canGoForward: false,
        userAgent: "desktop",
      },
      global: { plugins: [i18n] },
    });

    const input = wrapper.get<HTMLInputElement>('[data-testid="browser-address-input"]');
    await input.trigger("focus");
    // Merely focusing without editing must not show the submit button.
    expect(wrapper.find('[data-testid="browser-address-submit"]').exists()).toBe(false);

    await input.setValue("github.com");
    expect(wrapper.find('[data-testid="browser-address-submit"]').exists()).toBe(true);

    // IME composing Enter must NOT submit prematurely.
    await input.trigger("keydown", { key: "Enter", isComposing: true });
    expect(wrapper.emitted("submitUrl")).toBeUndefined();

    // Real Enter submits immediately and blur does not clobber the draft with the old URL.
    await input.trigger("keydown", { key: "Enter", isComposing: false });
    expect(wrapper.emitted("submitUrl")).toEqual([["github.com"]]);
    await input.trigger("blur");
    expect(input.element.value).toBe("github.com");

    // Clicking the explicit submit button after editing also works.
    await input.trigger("focus");
    await input.setValue("localhost:3000");
    await wrapper.get('[data-testid="browser-address-submit"]').trigger("click");
    expect(wrapper.emitted("submitUrl")).toEqual([["github.com"], ["localhost:3000"]]);
  });
});
