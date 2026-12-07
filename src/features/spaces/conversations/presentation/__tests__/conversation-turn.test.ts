import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it } from "vitest";

import { i18n } from "../../../../../foundation/i18n/instance";
import type { RunEvent } from "../../../../../shared/contracts/generated/spaces/RunEvent";
import { conversationMessage, runEvent } from "../../__tests__/support/conversation-transcripts";
import type { LiveTranscript } from "../../conversation-transcript";
import type { ConversationTurn } from "../../conversation-turns";
import SpaceConversationProcess from "../SpaceConversationProcess.vue";
import SpaceConversationShimmerText from "../SpaceConversationShimmerText.vue";
import SpaceConversationTurn from "../SpaceConversationTurn.vue";

function createTurn(overrides: Partial<ConversationTurn> = {}): ConversationTurn {
  return {
    id: "ask-1",
    prompt: conversationMessage("ask-1", "user", "Summarize this note"),
    answers: [],
    runId: "run",
    active: true,
    live: [],
    ...overrides,
  };
}

const started = (id: string, sequence: number, context?: Record<string, string>) =>
  runEvent(
    "conversation_tool_started",
    { toolCallId: id, title: `search_${id}`, ...(context ? { context } : {}) },
    sequence,
  );
const finished = (id: string, sequence: number, output?: Record<string, number | boolean>) =>
  runEvent(
    "conversation_tool_finished",
    { toolCallId: id, status: "completed", ...(output ? { output } : {}) },
    sequence,
  );

function live(...steps: LiveTranscript) {
  return createTurn({ live: steps });
}

function mountTurn(turn: ConversationTurn, events: readonly RunEvent[] = []) {
  return mount(SpaceConversationTurn, {
    props: { turn, messages: turn.prompt ? [turn.prompt] : [], events, busy: true },
    global: {
      plugins: [createPinia(), i18n],
      stubs: {
        SpaceConversationMessage: {
          name: "SpaceConversationMessage",
          props: ["message"],
          template: '<div data-test="answer">{{ message.id }}</div>',
        },
        UiMarkdown: {
          name: "UiMarkdown",
          props: ["content"],
          template: '<div data-test="markdown">{{ content }}</div>',
        },
      },
    },
  });
}

describe("SpaceConversationTurn", () => {
  it("shows one waiting line until the run has something to show", async () => {
    const wrapper = mountTurn(createTurn({ runId: undefined }));
    try {
      const shimmer = wrapper.findComponent(SpaceConversationShimmerText);
      expect(shimmer.props("indicator")).toBe(true);
      expect(shimmer.findAll(".conversation-work-mark")).toHaveLength(3);

      await wrapper.setProps({ turn: createTurn() });
      expect(wrapper.findComponent(SpaceConversationShimmerText).exists()).toBe(true);

      await wrapper.setProps({ turn: createTurn({ live: [{ kind: "text", text: "Here" }] }) });
      expect(wrapper.find('[role="status"]').exists()).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });

  it("shows live tools with argument summaries while working, then auto-folds into one summary pill once the answer arrives", async () => {
    const wrapper = mountTurn(live({ kind: "text", text: "Looking." }, { kind: "tool", id: "a" }), [
      started("a", 1, { query: "Emma Watson interview" }),
    ]);
    try {
      const process = wrapper.findComponent(SpaceConversationProcess);
      expect(process.exists()).toBe(true);
      // Expanded live while actively calling tools
      expect(wrapper.find('[data-testid="conversation-process-timeline"]').exists()).toBe(true);
      expect(process.text()).toContain("search_a");
      expect(process.text()).toContain("Emma Watson interview");

      // Second tool arrives while still working — timeline stays live with both calls
      await wrapper.setProps({
        turn: live({ kind: "text", text: "Looking." }, { kind: "tool", id: "a" }, { kind: "tool", id: "b" }),
        events: [
          started("a", 1, { query: "Emma Watson interview" }),
          finished("a", 2, { hits: 4 }),
          started("b", 3, { path: "brief.md" }),
        ],
      });
      expect(wrapper.findAll('[data-testid="conversation-tool-item"]')).toHaveLength(2);

      // Final answer begins streaming — process trace auto-collapses into a single summary pill
      await wrapper.setProps({
        turn: live(
          { kind: "text", text: "Looking." },
          { kind: "tool", id: "a" },
          { kind: "tool", id: "b" },
          { kind: "text", text: "Final grounded brief." },
        ),
        events: [
          started("a", 1, { query: "Emma Watson interview" }),
          finished("a", 2, { hits: 4 }),
          started("b", 3, { path: "brief.md" }),
          finished("b", 4, { ok: true }),
        ],
      });
      expect(wrapper.find('[data-testid="conversation-process-timeline"]').exists()).toBe(false);
      expect(wrapper.find('[data-test="markdown"]').text()).toBe("Final grounded brief.");

      // User can expand the summary pill on demand to inspect all tools and their Input/Output
      await wrapper.get('[data-testid="conversation-process-toggle"]').trigger("click");
      expect(wrapper.find('[data-testid="conversation-process-timeline"]').exists()).toBe(true);
      expect(wrapper.findAll('[data-testid="conversation-tool-item"]')).toHaveLength(2);
    } finally {
      wrapper.unmount();
    }
  });

  it("shows a clean single-line excerpt of each collapsed thinking step and hides the duplicate preview when expanded", async () => {
    const wrapper = mountTurn(
      live(
        {
          kind: "thinking",
          text: "**Inspecting space sources**\nRead all notes before drafting.",
          durationMs: 75_000,
        },
        { kind: "tool", id: "a" },
      ),
      [started("a", 1, { query: "brief" })],
    );
    try {
      const thinking = wrapper.get('[data-testid="conversation-thinking"]');
      expect(thinking.text()).toContain("1m 15s");
      expect(thinking.get('[data-testid="conversation-thinking-preview"]').text()).toBe(
        "Inspecting space sources",
      );

      await thinking.get("button").trigger("click");
      expect(thinking.find('[data-testid="conversation-thinking-preview"]').exists()).toBe(false);
      expect(thinking.text()).toContain("Read all notes before drafting.");
    } finally {
      wrapper.unmount();
    }
  });
});
