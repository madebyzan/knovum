import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";

import { i18n } from "../../../../../foundation/i18n/instance";
import type { SelectOption } from "../../../../../shared/ui/UiSelect.vue";
import SpaceAudioRecorder from "../SpaceAudioRecorder.vue";

const controllerMocks = vi.hoisted(() => ({
  start: vi.fn<() => Promise<void>>(),
  stop: vi.fn<() => Promise<void>>(),
  togglePause: vi.fn<() => void>(),
  switchDevice: vi.fn<(deviceId: string) => Promise<void>>(),
  invalidate: vi.fn<() => Promise<void>>(),
}));

const inputDevices = ref<{ deviceId: string; label: string }[]>([]);
const selectedDeviceId = ref("");

vi.mock("@tauri-apps/plugin-log", () => ({
  error: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
}));
vi.mock("../../use-audio-recorder-controller", () => ({
  useAudioRecorderController: () => ({
    isRecording: ref(true),
    isPaused: ref(false),
    isRequestingPermission: ref(false),
    isSaving: ref(false),
    captureProblem: ref(undefined),
    elapsedMs: ref(0),
    elapsedLabel: ref("00:00"),
    inputLevels: ref([0.2, 0.4]),
    inputDevices,
    selectedDeviceId,
    ...controllerMocks,
  }),
}));

describe("SpaceAudioRecorder", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    inputDevices.value = [];
    selectedDeviceId.value = "";
    controllerMocks.start.mockResolvedValue(undefined);
    controllerMocks.invalidate.mockResolvedValue(undefined);
    controllerMocks.switchDevice.mockResolvedValue(undefined);
  });

  it("renders the Reka UI microphone selector with non-empty option values when multiple inputs appear", async () => {
    const wrapper = mount(SpaceAudioRecorder, {
      props: {
        open: true,
        spaceId: "space-1",
        save: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
      },
      global: { plugins: [i18n] },
    });
    try {
      await flushPromises();
      expect(wrapper.findComponent({ name: "UiSelect" }).exists()).toBe(false);

      inputDevices.value = [
        { deviceId: "default", label: "MacBook Pro Microphone" },
        { deviceId: "airpods-1", label: "AirPods Pro" },
      ];
      await flushPromises();

      const select = wrapper.getComponent({ name: "UiSelect" });
      const options = select.props("options") as readonly SelectOption[];
      expect(options.every((option) => option.value.length > 0)).toBe(true);
      expect(select.props("modelValue")).toBe("default");

      // Opening the Reka UI dropdown mounts every SelectItem, which throws if any value is "".
      await wrapper.get('button[role="combobox"]').trigger("click");
      await flushPromises();

      select.vm.$emit("update:modelValue", "device:airpods-1");
      await flushPromises();
      expect(controllerMocks.switchDevice).toHaveBeenCalledWith("airpods-1");

      select.vm.$emit("update:modelValue", "default");
      await flushPromises();
      expect(controllerMocks.switchDevice).toHaveBeenCalledWith("");
    } finally {
      wrapper.unmount();
    }
  });
});
