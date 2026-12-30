import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { i18n } from "../../../../../foundation/i18n/instance";
import type { PublishRecord } from "../../../../../shared/contracts/generated/spaces/PublishRecord";
import SpacePublishRecordInspector from "../SpacePublishRecordInspector.vue";

function makeRecord(overrides: Partial<PublishRecord> = {}): PublishRecord {
  return {
    id: "rec-1",
    spaceId: "space-1",
    spaceTitle: "Research",
    platformId: "x",
    deliveryChannel: "browser_extension",
    status: "queued",
    failureCategory: null,
    diagnostics: [],
    screenshotPath: null,
    contentHash: "hash-1",
    scheduledAt: null,
    payload: {
      title: "Launch note",
      subtitle: null,
      digest: null,
      bodyMarkdown: "Body",
      bodyHtml: "",
      plainText: "Body",
      threadItems: [],
      tags: [],
      citations: [],
      themeId: null,
      coverAssetId: null,
      subreddit: null,
      scheduledAt: null,
      postMode: null,
      assetIds: [],
    },
    externalUrl: null,
    errorMessage: null,
    sources: [],
    latestMetrics: null,
    hasSourceDrift: false,
    createdAt: 1000,
    updatedAt: 1000,
    publishedAt: null,
    ...overrides,
  };
}

describe("SpacePublishRecordInspector", () => {
  it("starts clean for queued records and syncs live status and externalUrl updates", async () => {
    const wrapper = mount(SpacePublishRecordInspector, {
      props: { record: makeRecord({ status: "queued", externalUrl: null }) },
      global: { plugins: [i18n] },
    });
    try {
      expect(wrapper.find('button[type="submit"]').exists()).toBe(false);

      await wrapper.setProps({
        record: makeRecord({
          status: "published",
          externalUrl: "https://x.com/knovum/status/99",
          updatedAt: 2000,
        }),
      });
      await nextTick();

      expect(wrapper.find('button[type="submit"]').exists()).toBe(false);
      expect(wrapper.text()).toContain("x.com/knovum/status/99");
    } finally {
      wrapper.unmount();
    }
  });
});
