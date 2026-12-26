import { afterEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";

import { useIntegrationSettingsState } from "../use-integration-settings-state";

const scopes: ReturnType<typeof effectScope>[] = [];
function integrationState(options: Parameters<typeof useIntegrationSettingsState<{ count: number }>>[0]) {
  const scope = effectScope();
  scopes.push(scope);
  return scope.run(() => useIntegrationSettingsState(options))!;
}

describe("integration state transactional commits", () => {
  afterEach(() => {
    for (const scope of scopes.splice(0)) scope.stop();
  });

  it("commits updates atomically once without redundant saves", async () => {
    const save = vi.fn<(_value: { count: number }) => Promise<void>>().mockResolvedValue(undefined);
    const state = integrationState({
      initial: { count: 0 },
      load: async () => ({ count: 0 }),
      save,
      reset: async () => {},
    });
    await state.ensureLoaded();

    await state.commit((draft) => {
      draft.count = 1;
    });

    expect(save).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledWith({ count: 1 });
    expect(state.value.value.count).toBe(1);
  });

  it("rolls back reactive state automatically when persistence fails", async () => {
    const failure = new Error("save failed");
    const state = integrationState({
      initial: { count: 0 },
      load: async () => ({ count: 5 }),
      save: vi.fn<() => Promise<void>>().mockRejectedValue(failure),
      reset: async () => {},
    });
    await state.ensureLoaded();

    await expect(
      state.commit((draft) => {
        draft.count = 99;
      }),
    ).rejects.toBe(failure);
    expect(state.value.value.count).toBe(5);
    expect(state.saveError.value).toBe(failure);
  });

  it("settles an in-flight commit before resetting and persists subsequent commits", async () => {
    let release!: () => void;
    const save = vi.fn<(_value: { count: number }) => Promise<void>>().mockResolvedValue(undefined);
    save.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const reset = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const state = integrationState({
      initial: { count: 0 },
      load: async () => ({ count: 0 }),
      save,
      reset,
    });
    await state.ensureLoaded();
    const saving = state.commit((draft) => {
      draft.count = 1;
    });
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    const resetting = state.reset();
    expect(reset).not.toHaveBeenCalled();
    release();
    await Promise.all([saving, resetting]);
    await state.commit((draft) => {
      draft.count = 2;
    });
    expect(save).toHaveBeenLastCalledWith({ count: 2 });
    expect(reset).toHaveBeenCalledOnce();
  });

  it("clears failed load state after a successful reset", async () => {
    const state = integrationState({
      initial: { count: 0 },
      load: async () => {
        throw new Error("invalid settings");
      },
      save: async () => {},
      reset: async () => {},
    });
    await state.ensureLoaded();
    expect(state.loadError.value).toBeDefined();
    await state.reset();
    expect(state.ready.value).toBe(true);
    expect(state.loadError.value).toBeUndefined();
    expect(state.saveError.value).toBeUndefined();
  });

  it("retains a usable value and exposes reset failures", async () => {
    const failure = new Error("reset failed");
    const state = integrationState({
      initial: { count: 0 },
      load: async () => ({ count: 1 }),
      save: async () => {},
      reset: async () => {
        throw failure;
      },
    });
    await state.ensureLoaded();
    await expect(state.reset()).rejects.toBe(failure);
    expect(state.value.value.count).toBe(1);
    expect(state.loading.value).toBe(false);
    expect(state.loadError.value).toBe(failure);
  });
});
