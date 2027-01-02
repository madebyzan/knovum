import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick, ref } from "vue";
import { createI18n } from "vue-i18n";

import UiActivityMark from "../UiActivityMark.vue";
import UiShimmerText from "../UiShimmerText.vue";
import UiSkeleton from "../UiSkeleton.vue";
import UiSpinner from "../UiSpinner.vue";
import { useDelayedLoading } from "../use-delayed-loading";

const testI18n = createI18n({
  legacy: false,
  locale: "en",
  messages: { en: { common: { loading: "Loading" } } },
});

describe("shared loading primitives", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders three harmonic bars or the Knovum spark mark in UiActivityMark", () => {
    const bars = mount(UiActivityMark, { props: { tone: "accent" } });
    expect(bars.findAll(".ui-activity-bar")).toHaveLength(3);
    expect(bars.classes()).toContain("text-fg-accent");

    const spark = mount(UiActivityMark, { props: { variant: "spark", size: "md" } });
    expect(spark.find(".ui-activity-spark svg").exists()).toBe(true);
  });

  it("renders shimmer text with optional bars or spark indicator", () => {
    const plain = mount(UiShimmerText, { slots: { default: "Loading" } });
    expect(plain.text()).toBe("Loading");
    expect(plain.findComponent(UiActivityMark).exists()).toBe(false);

    const withSpark = mount(UiShimmerText, {
      props: { indicator: "spark" },
      slots: { default: "Thinking" },
    });
    expect(withSpark.findComponent(UiActivityMark).props("variant")).toBe("spark");
    expect(withSpark.text()).toContain("Thinking");
  });

  it("renders UiSkeleton with optional cascade delay and rounding", () => {
    const wrapper = mount(UiSkeleton, { props: { rounded: "full", delayMs: 120, class: "h-3 w-2/3" } });
    expect(wrapper.attributes("aria-hidden")).toBe("true");
    expect(wrapper.classes()).toContain("rounded-full");
    expect(wrapper.attributes("style")).toContain("--ui-skeleton-delay: 120ms");
  });

  it("renders UiSpinner as indeterminate status, determinate progressbar, or decorative icon", () => {
    const spinner = mount(UiSpinner, {
      props: { size: "lg", tone: "accent", label: "Rendering" },
      global: { plugins: [testI18n] },
    });
    expect(spinner.attributes("role")).toBe("status");
    expect(spinner.attributes("aria-label")).toBe("Rendering");
    expect(spinner.classes()).toContain("size-5");
    expect(spinner.classes()).toContain("text-fg-accent");
    expect(spinner.classes()).toContain("ui-spinner-rotator");

    const ring = mount(UiSpinner, {
      props: { progress: 64, label: "Downloading" },
    });
    expect(ring.attributes("role")).toBe("progressbar");
    expect(ring.attributes("aria-valuenow")).toBe("64");
    expect(ring.classes()).not.toContain("ui-spinner-rotator");
    expect(ring.findAll("circle")[1]?.attributes("stroke-dashoffset")).toBeDefined();

    const decorative = mount(UiSpinner, { props: { decorative: true, tone: "current" } });
    expect(decorative.attributes("aria-hidden")).toBe("true");
    expect(decorative.attributes("role")).toBeUndefined();
  });

  it("delays revealing loading state until work exceeds threshold and respects minVisibleMs", async () => {
    vi.useFakeTimers();
    const loading = ref(true);
    let shown: Readonly<ReturnType<typeof ref<boolean>>> | undefined;

    const Harness = defineComponent({
      setup() {
        shown = useDelayedLoading(loading, { delayMs: 150, minVisibleMs: 200 });
        return {};
      },
      template: "<div />",
    });

    const wrapper = mount(Harness);
    try {
      expect(shown?.value).toBe(false);
      vi.advanceTimersByTime(100);
      expect(shown?.value).toBe(false);

      vi.advanceTimersByTime(50);
      expect(shown?.value).toBe(true);

      loading.value = false;
      await nextTick();
      vi.advanceTimersByTime(100);
      expect(shown?.value).toBe(true);

      vi.advanceTimersByTime(100);
      expect(shown?.value).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });
});
