import { flushPromises, mount } from "@vue/test-utils";
import { expect, it, onTestFinished, vi } from "vitest";
import { readonly, shallowRef } from "vue";

import type { DictationSnapshot } from "../../../shared/contracts/generated/dictation/DictationSnapshot";
import DictationOverlay from "../DictationOverlay.vue";
import type { useDictationSession } from "../use-dictation-session";

const mocks = vi.hoisted(() => ({ session: vi.fn<typeof useDictationSession>() }));
vi.mock("../use-dictation-session", () => ({ useDictationSession: mocks.session }));
vi.mock("../../../foundation/i18n/instance", () => ({ i18n: { global: { t: (key: string) => key } } }));
vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

it("shows resource preparation and cancellation, then switches to transcription after preparation", async () => {
  const state = shallowRef<DictationSnapshot>({
    phase: "preparing_resources",
    resources: { stage: "downloading", downloaded: 1024, total: 2048, percent: 50 },
    sessionId: "recording",
    startedAt: 1,
    sourceApplicationName: "Editor",
    text: null,
    language: null,
    outcome: null,
    capturedNodeId: null,
    errorCode: null,
    errorMessage: null,
  });
  type Session = ReturnType<typeof useDictationSession>;
  const cancel = vi.fn<Session["cancel"]>().mockResolvedValue(undefined);
  mocks.session.mockReturnValue({
    state: readonly(state),
    start: vi.fn<Session["start"]>().mockResolvedValue(undefined),
    stop: vi.fn<Session["stop"]>(),
    cancel,
    dismiss: vi.fn<Session["dismiss"]>(),
    copy: vi.fn<Session["copy"]>(),
  });
  const wrapper = mount(DictationOverlay, { global: { stubs: { UiDialog: true } } });
  onTestFinished(() => wrapper.unmount());
  await flushPromises();
  expect(wrapper.get('[role="status"]').text()).toContain("dictation.preparingResources");
  expect(wrapper.get('[data-testid="dictation-resource-progress"]').text()).toContain("1.0 KiB / 2.0 KiB");
  await wrapper.get("button").trigger("click");
  expect(cancel).toHaveBeenCalledOnce();
  state.value = { ...state.value, phase: "transcribing", resources: null };
  await flushPromises();
  expect(wrapper.get('[role="status"]').text()).toContain("dictation.transcribing");
  expect(wrapper.find('[data-testid="dictation-resource-progress"]').exists()).toBe(false);
});

it("shows voice-to-inbox recording status and stays silent when voice note saves to inbox", async () => {
  const state = shallowRef<DictationSnapshot>({
    phase: "recording",
    resources: null,
    sessionId: "voice-inbox-1",
    startedAt: 1,
    sourceApplicationName: "Safari",
    text: null,
    language: null,
    outcome: null,
    capturedNodeId: null,
    errorCode: null,
    errorMessage: null,
  });
  type Session = ReturnType<typeof useDictationSession>;
  mocks.session.mockReturnValue({
    state: readonly(state),
    start: vi.fn<Session["start"]>().mockResolvedValue(undefined),
    stop: vi.fn<Session["stop"]>(),
    cancel: vi.fn<Session["cancel"]>().mockResolvedValue(undefined),
    dismiss: vi.fn<Session["dismiss"]>(),
    copy: vi.fn<Session["copy"]>(),
  });
  const wrapper = mount(DictationOverlay, { global: { stubs: { UiDialog: true } } });
  onTestFinished(() => wrapper.unmount());
  await flushPromises();
  expect(wrapper.get('[role="status"]').text()).toContain("dictation.recording");
  state.value = {
    ...state.value,
    phase: "result",
    text: "Voice note text",
    outcome: "saved_to_inbox",
    capturedNodeId: "node-1",
  };
  await flushPromises();
  expect(wrapper.find('[role="status"]').exists()).toBe(false);
});

it("dismisses empty capture failures quietly instead of opening an empty transcript dialog", async () => {
  const state = shallowRef<DictationSnapshot>({
    phase: "recording",
    resources: null,
    sessionId: "voice-empty-1",
    startedAt: 1,
    sourceApplicationName: "Knovum",
    text: null,
    language: null,
    outcome: null,
    capturedNodeId: null,
    errorCode: null,
    errorMessage: null,
  });
  type Session = ReturnType<typeof useDictationSession>;
  const dismiss = vi.fn<Session["dismiss"]>().mockResolvedValue(undefined);
  mocks.session.mockReturnValue({
    state: readonly(state),
    start: vi.fn<Session["start"]>().mockResolvedValue(undefined),
    stop: vi.fn<Session["stop"]>(),
    cancel: vi.fn<Session["cancel"]>().mockResolvedValue(undefined),
    dismiss,
    copy: vi.fn<Session["copy"]>(),
  });
  const wrapper = mount(DictationOverlay, { global: { stubs: { UiDialog: true } } });
  onTestFinished(() => wrapper.unmount());
  await flushPromises();
  state.value = {
    ...state.value,
    phase: "failed",
    text: null,
    errorCode: "audio_capture_empty",
  };
  await flushPromises();
  expect(dismiss).toHaveBeenCalledOnce();
});

it("keeps the fallback transcript dialog open when saving to inbox fails with recognized text", async () => {
  const state = shallowRef<DictationSnapshot>({
    phase: "result",
    resources: null,
    sessionId: "voice-fail-1",
    startedAt: 1,
    sourceApplicationName: "Safari",
    text: "Preserved voice note transcript",
    language: "en",
    outcome: "failed",
    capturedNodeId: null,
    errorCode: "dictation_inbox_capture_failed",
    errorMessage: "Database busy",
  });
  type Session = ReturnType<typeof useDictationSession>;
  const dismiss = vi.fn<Session["dismiss"]>().mockResolvedValue(undefined);
  mocks.session.mockReturnValue({
    state: readonly(state),
    start: vi.fn<Session["start"]>().mockResolvedValue(undefined),
    stop: vi.fn<Session["stop"]>(),
    cancel: vi.fn<Session["cancel"]>().mockResolvedValue(undefined),
    dismiss,
    copy: vi.fn<Session["copy"]>().mockResolvedValue(undefined),
  });
  const wrapper = mount(DictationOverlay, { global: { stubs: { UiDialog: true } } });
  onTestFinished(() => wrapper.unmount());
  await flushPromises();
  expect(dismiss).not.toHaveBeenCalled();
  expect(wrapper.find("ui-dialog-stub").attributes("open")).toBe("true");
});
