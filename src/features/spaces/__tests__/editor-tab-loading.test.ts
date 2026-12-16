import { effectScope, shallowRef } from "vue";
import { describe, expect, it } from "vitest";

import { isEditorTabLoading, useEditorTabLoading } from "../session/editor-tab-loading";

describe("editor-tab-loading", () => {
  it("tracks independent loading reasons per tab and clears them on completion or scope dispose", () => {
    const mountLoading = shallowRef(true);
    const bootstrapLoading = shallowRef(true);
    const scope = effectScope();

    scope.run(() => {
      useEditorTabLoading("video:tab-1", "mount", mountLoading);
      useEditorTabLoading("video:tab-1", "bootstrap", bootstrapLoading);
    });

    expect(isEditorTabLoading("video:tab-1")).toBe(true);
    expect(isEditorTabLoading("doc:tab-2")).toBe(false);

    mountLoading.value = false;
    expect(isEditorTabLoading("video:tab-1")).toBe(true);

    bootstrapLoading.value = false;
    expect(isEditorTabLoading("video:tab-1")).toBe(false);

    bootstrapLoading.value = true;
    expect(isEditorTabLoading("video:tab-1")).toBe(true);

    scope.stop();
    expect(isEditorTabLoading("video:tab-1")).toBe(false);
  });
});
