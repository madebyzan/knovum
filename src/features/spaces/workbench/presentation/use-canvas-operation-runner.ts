import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import { useNodeOperationGate, type NodeOperationEffect } from "../../canvas/host/use-node-operation-gate";
import { reportEditorProtection } from "../../session/editor-protection-feedback";

export function useCanvasOperationRunner() {
  const gate = useNodeOperationGate();

  function run(effect: NodeOperationEffect, operation: () => Promise<unknown>) {
    if (!gate.allows(effect)) return;
    void Promise.resolve()
      .then(() => (gate.allows(effect) ? operation() : undefined))
      .catch((error: unknown) => {
        if (!reportEditorProtection(error)) toast.error(getErrorMessage(error));
      });
  }

  return { allows: gate.allows, run };
}
