import { getErrorMessage } from "../../../foundation/errors/error-format";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import { observeResourceRun } from "../../../foundation/runs/resource-run-observation";
import type { RunListener } from "../../../foundation/runs/run-audience";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import type { OutputFrame } from "../../../shared/contracts/generated/spaces/OutputFrame";
import type { RunObservation } from "../../../shared/contracts/generated/spaces/RunObservation";
import type { StartSpaceActionRequest } from "../../../shared/contracts/generated/spaces/StartSpaceActionRequest";
import { toast } from "../../../shared/ui/toast";
import { useSpaceStore } from "../session/space-store";
import type { CreationSource } from "./catalog/creation-source";

interface StartActionOptions {
  actionId: string;
  sources: readonly CreationSource[];
  parameters: Record<string, unknown>;
  title: string;
  target?: TaskTarget | undefined;
  /** Where the person framed the output; without one it joins its sources' field. */
  outputFrame?: OutputFrame | undefined;
  onUpdate?: RunListener | undefined;
}

export async function startDerivationAction({
  actionId,
  sources,
  parameters,
  title,
  target,
  outputFrame,
  onUpdate,
}: StartActionOptions) {
  const store = useSpaceStore();

  const spaceId = store.activeSpaceId;
  if (!spaceId) return;
  const request: StartSpaceActionRequest = {
    requestId: crypto.randomUUID(),
    spaceId,
    actionId,
    parameters,
    sources: sources.map(({ nodeId, sourceRevision, revisionBasis }) => ({
      nodeId,
      sourceRevision,
      revisionBasis,
    })),
    target: target ? { ...target } : null,
    outputFrame: outputFrame ?? null,
  };
  try {
    const run = await invokeCommand<RunObservation>("plugin:spaces|start_action", { request });
    observeResourceRun(run, title, onUpdate);
    return run;
  } catch (error) {
    toast.error(getErrorMessage(error));
    return undefined;
  }
}
