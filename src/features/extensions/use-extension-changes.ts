import { useMutation, useQueryClient } from "@tanstack/vue-query";

import { EXTENSION_QUERY_KEY } from "../../foundation/extensions/extension-availability-query";
import type { ExtensionChange } from "../../shared/contracts/generated/extensions/ExtensionChange";

/**
 * The one owner of agent-extension writes: every operation runs through a shared mutation that
 * invalidates the extension query family when it settles. `run` is fire-and-forget and never
 * rejects because TanStack still records the failure on `error` for the caller's rendering;
 * `track` additionally remembers the admitted write so settings-leave can await it.
 */
export function useExtensionChanges() {
  const client = useQueryClient();
  const changes = useMutation({
    mutationFn: (operation: () => Promise<ExtensionChange<unknown> | void>) => operation(),
    onSettled: () => client.invalidateQueries({ queryKey: EXTENSION_QUERY_KEY }),
  });
  let pending: Promise<boolean> | undefined;

  function run(operation: () => Promise<ExtensionChange<unknown> | void>): Promise<boolean> {
    return changes.mutateAsync(operation).then(
      () => true,
      () => false,
    );
  }

  function track(operation: () => Promise<ExtensionChange<unknown> | void>): Promise<boolean> {
    const completion = run(operation).finally(() => {
      if (pending === completion) pending = undefined;
    });
    pending = completion;
    return completion;
  }

  function pendingChange(): Promise<boolean> | undefined {
    return pending;
  }

  return Object.assign(changes, { run, track, pendingChange });
}
