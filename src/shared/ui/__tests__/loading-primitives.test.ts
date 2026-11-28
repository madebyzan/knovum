import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import UiActivityMark from "../UiActivityMark.vue";
import UiShimmerText from "../UiShimmerText.vue";
import UiSkeleton from "../UiSkeleton.vue";
import UiSpinner from "../UiSpinner.vue";

const testI18n = createI18n({
  legacy: false,
  locale: "en",
  messages: { en: { common: { loading: "Loading" } } },
});

describe("shared loading primitives", () => {
  it("renders three harmonic bars or the Knovum spark mark in UiActivityMark", () => {
    const bars = mount(UiActivityMark, { props: { barClass: "custom-bar" } });
    expect(bars.findAll(".ui-activity-bar")).toHaveLength(3);
    expect(bars.findAll(".custom-bar")).toHaveLength(3);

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

  it("renders UiSpinner with accessible status role and tone classes", () => {
    const wrapper = mount(UiSpinner, {
      props: { size: "lg", tone: "accent", label: "Rendering" },
      global: { plugins: [testI18n] },
    });
    expect(wrapper.attributes("role")).toBe("status");
    expect(wrapper.attributes("aria-label")).toBe("Rendering");
    expect(wrapper.classes()).toContain("size-5");
    expect(wrapper.classes()).toContain("text-fg-accent");
  });
});
