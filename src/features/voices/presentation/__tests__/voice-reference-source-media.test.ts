import { flushPromises, mount } from "@vue/test-utils";
import { expect, it, onTestFinished, vi } from "vitest";
import { defineComponent } from "vue";

import type * as LocalModelChoice from "../../../../foundation/ai/local-model-choice";
import { i18n } from "../../../../foundation/i18n/instance";
import type { VoiceReferenceMediaSource } from "../../../../foundation/voices/use-voice-reference-editor";
import type * as ipc from "../../../../foundation/voices/voice-reference-ipc";
import VoiceReferenceEditor from "../VoiceReferenceEditor.vue";

const { prepare, cancel } = vi.hoisted(() => ({
  prepare: vi.fn<typeof ipc.prepareVoiceReference>(),
  cancel: vi.fn<(jobId: string) => Promise<boolean>>(),
}));
vi.mock("../../../../foundation/desktop/asset-url", () => ({ toDesktopAssetUrl: (path: string) => path }));
vi.mock("../../../../foundation/voices/voice-reference-ipc", () => ({ prepareVoiceReference: prepare }));
vi.mock("../../../../foundation/voices/voice-ipc", () => ({ cancelSpeechGeneration: cancel }));
vi.mock("../../../../foundation/ai/local-model-choice", async (importOriginal) => ({
  ...(await importOriginal<typeof LocalModelChoice>()),
  preferredLocalModel: async () => "whisperSmall" as const,
}));
const Player = defineComponent({
  name: "SpeechMediaPlayer",
  props: ["kind", "source"],
  emits: ["loaded"],
  template: "<div />",
});

it("keeps a reference cancellation failure with the active operation", async () => {
  prepare.mockReturnValue(new Promise(() => {}));
  cancel.mockRejectedValue(new Error("Cancellation failed"));
  const wrapper = mount(VoiceReferenceEditor, {
    props: {
      language: "en",
      disabled: false,
      sourceMedia: {
        kind: "audio",
        assetPath: "/voice.wav",
        sourceRevision: "sha256:source",
      },
    },
    global: { plugins: [i18n], stubs: { SpeechMediaPlayer: Player } },
  });
  onTestFinished(() => wrapper.unmount());
  wrapper.getComponent(Player).vm.$emit("loaded", 10_000);
  await flushPromises();
  await wrapper.get('[data-testid="reference-prepare"]').trigger("click");
  await flushPromises();
  await wrapper.get('[data-testid="reference-cancel"]').trigger("click");
  await flushPromises();
  expect(cancel).toHaveBeenCalled();
  expect(wrapper.find('[role="alert"]').exists()).toBe(true);
});

it.each(["audio", "video"] as const)(
  "uses the selected %s source and freezes its reference interval",
  async (kind) => {
    const assetPath = kind === "video" ? "/interview.mp4" : "/interview.wav";
    const media: VoiceReferenceMediaSource = {
      kind,
      assetPath,
      sourceRevision: "sha256:source",
    };
    prepare.mockResolvedValue({
      sourcePath: assetPath,
      sourceRevision: "sha256:source",
      startMs: 5_000,
      endMs: 15_000,
      transcript: "Interview",
      model: "whisperSmall",
    });
    const wrapper = mount(VoiceReferenceEditor, {
      props: { sourceMedia: media, language: "en", disabled: false },
      global: { plugins: [i18n], stubs: { SpeechMediaPlayer: Player } },
    });
    onTestFinished(() => wrapper.unmount());
    expect(wrapper.find('[data-testid="reference-choose"]').exists()).toBe(false);
    expect(wrapper.getComponent(Player).props()).toMatchObject({ kind, source: assetPath });
    wrapper.getComponent(Player).vm.$emit("loaded", 20_000);
    await flushPromises();
    await wrapper.get('[data-testid="reference-start"]').setValue("5");
    await wrapper.get('[data-testid="reference-end"]').setValue("15");
    await wrapper.get('[data-testid="reference-prepare"]').trigger("click");
    await flushPromises();
    expect(prepare).toHaveBeenLastCalledWith(
      expect.objectContaining({ sourcePath: assetPath, startMs: 5_000, endMs: 15_000 }),
    );
    expect(prepare.mock.calls.at(-1)?.[0]).not.toHaveProperty("spaceId");
    expect(wrapper.emitted("update:modelValue")?.at(-1)?.[0]).toMatchObject({
      sourceRevision: "sha256:source",
    });
  },
);
