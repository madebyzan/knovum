import { mount } from "@vue/test-utils";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { computed, shallowRef } from "vue";
import type * as VueI18n from "vue-i18n";

import UiSelect from "../../../../shared/ui/UiSelect.vue";
import type { CanvasGenerator } from "../generators/canvas-generator";
import type { GeneratorSpec } from "../generators/generator-spec";
import SpaceCanvasGeneratorInputMode from "../generators/presentation/SpaceCanvasGeneratorInputMode.vue";

const EMPTY_SPEC: GeneratorSpec = {
  inputModes: [],
  aspectRatios: [],
  durationsSeconds: [],
  resolutions: [],
  defaultResolution: undefined,
  qualities: [],
  defaultQuality: undefined,
  audioMode: undefined,
  defaultAudio: undefined,
  maxReferenceImages: 0,
};

const mocks = vi.hoisted(() => ({
  spec: {
    value: {
      inputModes: [],
      aspectRatios: [],
      durationsSeconds: [],
      resolutions: [],
      defaultResolution: undefined,
      qualities: [],
      defaultQuality: undefined,
      audioMode: undefined,
      defaultAudio: undefined,
      maxReferenceImages: 0,
    } as GeneratorSpec,
  },
}));
vi.mock("../generators/presentation/use-generator-spec", () => ({
  useGeneratorSpec: () => ({ spec: computed(() => mocks.spec.value), published: shallowRef(undefined) }),
}));
vi.mock("../generators/generator-store", () => ({
  useCanvasGeneratorStore: () => ({ update: () => undefined }),
}));
vi.mock("vue-i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof VueI18n>()),
  useI18n: () => ({ t: (key: string) => key }),
}));

function videoGenerator(overrides: Partial<CanvasGenerator> = {}): CanvasGenerator {
  return {
    id: "generator",
    spaceId: "space",
    kind: "video",
    x: 0,
    y: 0,
    prompt: "",
    inputMode: "text-to-video",
    aspectRatio: "16:9",
    durationSeconds: 5,
    outputFormat: "markdown",
    references: [],
    target: undefined,
    submission: undefined,
    ...overrides,
  };
}

type OfferedModes = { options: { value: string; disabled?: boolean }[] };

function offeredModes(wrapper: ReturnType<typeof mount>) {
  return (wrapper.findComponent(UiSelect).vm.$props as unknown as OfferedModes).options;
}

beforeEach(() => {
  mocks.spec.value = { ...EMPTY_SPEC };
});

it("offers exactly the modes the chosen model publishes, and none of them disabled", () => {
  mocks.spec.value = {
    ...EMPTY_SPEC,
    inputModes: ["text-to-video", "first-last-frame"],
    aspectRatios: ["16:9"],
    durationsSeconds: [5, 10],
    maxReferenceImages: 4,
  };
  const wrapper = mount(SpaceCanvasGeneratorInputMode, { props: { generator: videoGenerator() } });
  onTestFinished(() => wrapper.unmount());

  const field = wrapper.get("[data-generator-input-mode]");
  expect(field.attributes("aria-label")).toBe("spaces.creation.generator.inputMode");
  expect(offeredModes(wrapper).map(({ value }) => value)).toEqual(["text-to-video", "first-last-frame"]);
  expect(offeredModes(wrapper).filter(({ disabled }) => disabled)).toEqual([]);
});

it("offers no mode choice where the output has none", () => {
  const wrapper = mount(SpaceCanvasGeneratorInputMode, {
    props: { generator: videoGenerator({ kind: "image" }) },
  });
  onTestFinished(() => wrapper.unmount());
  expect(wrapper.find("[data-generator-input-mode]").exists()).toBe(false);
});
