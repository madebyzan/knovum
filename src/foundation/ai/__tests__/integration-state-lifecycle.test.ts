import { describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";

import { useIntegrationSettingsState } from "../use-integration-settings-state";

function session() {
  const save = vi.fn<(_value: { count: number }) => Promise<void>>().mockResolvedValue(undefined);
  const scope = effectScope();
  const state = scope.run(() =>
    useIntegrationSettingsState({
      initial: { count: 0 },
      load: async () => ({ count: 0 }),
      save,
      reset: async () => {},
    }),
  )!;
  return { scope, state, save };
}

describe("integration settings scope", () => {
  it("persists only through explicit atomic commits and never through implicit watchers", async () => {
    const { scope, state, save } = session();
    await state.ensureLoaded();
    await state.commit((draft) => {
      draft.count = 1;
    });
    scope.stop();
    expect(save).toHaveBeenCalledOnce();
    expect(save).toHaveBeenLastCalledWith({ count: 1 });
  });
});
