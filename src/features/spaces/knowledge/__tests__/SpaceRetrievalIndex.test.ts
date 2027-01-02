import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";

import { i18n } from "../../../../foundation/i18n/instance";
import type { KnowledgeIndexState } from "../../../../shared/contracts/generated/spaces/KnowledgeIndexState";
import SpaceRetrievalIndex from "../presentation/SpaceRetrievalIndex.vue";

const indexQuery = {
  data: ref<KnowledgeIndexState | undefined>(undefined),
  isFetching: ref(false),
  error: ref<Error | null>(null),
  refetch: vi.fn<() => Promise<void>>().mockResolvedValue(),
};

vi.mock("../../session/knowledge/queries/use-knowledge-index-state-query", () => ({
  useKnowledgeIndexStateQuery: () => indexQuery,
}));

vi.mock("../../session/space-store", () => ({
  useSpaceStore: () => ({ activeSpaceId: ref("space-1") }),
}));

function mountIndex() {
  return mount(SpaceRetrievalIndex, {
    global: {
      plugins: [i18n],
      stubs: { UiIconButton: true },
    },
  });
}

describe("SpaceRetrievalIndex", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    i18n.global.locale.value = "en";
    indexQuery.data.value = undefined;
    indexQuery.isFetching.value = false;
    indexQuery.error.value = null;
  });

  it("shows a quiet status row without progress bar or chunk counts when up to date", () => {
    indexQuery.data.value = {
      total: 168,
      indexed: 168,
      pending: 0,
      searchable: true,
      rebuilding: false,
      indexing: false,
      indexedAt: Date.UTC(2026, 11, 22),
    };
    const wrapper = mountIndex();

    expect(wrapper.text()).toContain("Up to date");
    expect(wrapper.text()).not.toContain("168");
    expect(wrapper.text()).not.toContain("100%");
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("shows progress and an inline update action without chunk counts when behind", () => {
    indexQuery.data.value = {
      total: 100,
      indexed: 75,
      pending: 25,
      searchable: true,
      rebuilding: false,
      indexing: false,
      indexedAt: Date.UTC(2026, 11, 22),
    };
    const wrapper = mountIndex();

    expect(wrapper.text()).toContain("Some content is not indexed yet");
    expect(wrapper.text()).toContain("75%");
    expect(wrapper.text()).toContain("Update index");
    expect(wrapper.text()).not.toContain("25");
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it("shows an inline build action without a progress bar when unbuilt", () => {
    indexQuery.data.value = {
      total: 42,
      indexed: 0,
      pending: 42,
      searchable: false,
      rebuilding: false,
      indexing: false,
      indexedAt: null,
    };
    const wrapper = mountIndex();

    expect(wrapper.text()).toContain("Not indexed yet");
    expect(wrapper.text()).toContain("Build index");
    expect(wrapper.text()).not.toContain("42");
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    wrapper.unmount();
  });
});
