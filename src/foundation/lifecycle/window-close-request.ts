import { isApplicationLeaveCancelled } from "../../shared/contracts/application-leave";
import type { WindowCloseAction } from "../../shared/contracts/generated/core/WindowCloseAction";
import { closeCurrentWindow, listenCurrentWindowCloseRequested } from "../desktop/current-window";
import { logDesktopError } from "../desktop/logger";
import { formatErrorDiagnostic } from "../errors/error-format";
import { invokeCommand } from "../ipc/invoke-command";
import { isApplicationTransitioning, runApplicationTransition } from "./application-transition";
import { startRequestHeartbeat } from "./request-heartbeat";

interface WindowCloseCoordination {
  flush(): Promise<void>;
  reportFailure(error: unknown, retry?: () => void): void;
}

let handlingClose = false;

export function attachWindowCloseListener(coordination: WindowCloseCoordination) {
  return listenCurrentWindowCloseRequested(async (event) => {
    event.preventDefault();
    if (handlingClose) return;
    handlingClose = true;
    try {
      await handleWindowClose(coordination);
    } finally {
      handlingClose = false;
    }
  });
}

async function handleWindowClose(coordination: WindowCloseCoordination) {
  let requestId: number;
  try {
    requestId = await invokeCommand<number>("plugin:desktop|start_window_close");
  } catch (error) {
    await logDesktopError(`Window close could not begin: ${formatErrorDiagnostic(error)}`);
    coordination.reportFailure(error, retryWindowClose);
    return;
  }
  if (isApplicationTransitioning()) {
    await completeWindowClose(requestId, "keepOpen");
    return;
  }
  const stopHeartbeat = startRequestHeartbeat(() => acknowledgeWindowClose(requestId));
  try {
    await runApplicationTransition(async () => {
      await coordination.flush();
      await invokeCommand("plugin:desktop|complete_window_close", { requestId, action: "hide" });
    });
  } catch (error) {
    if (!isApplicationLeaveCancelled(error)) {
      await logDesktopError(`Window close commit failed: ${formatErrorDiagnostic(error)}`);
      coordination.reportFailure(error, retryWindowClose);
    }
    await completeWindowClose(requestId, "keepOpen");
  } finally {
    stopHeartbeat();
  }
}

async function acknowledgeWindowClose(requestId: number) {
  try {
    await invokeCommand("plugin:desktop|acknowledge_window_close", { requestId });
    return true;
  } catch (error) {
    await logDesktopError(`Window close acknowledgement failed: ${formatErrorDiagnostic(error)}`);
    return false;
  }
}

async function completeWindowClose(requestId: number, action: WindowCloseAction) {
  try {
    await invokeCommand("plugin:desktop|complete_window_close", { requestId, action });
  } catch (error) {
    await logDesktopError(`Window close completion failed: ${formatErrorDiagnostic(error)}`);
  }
}

function retryWindowClose() {
  void closeCurrentWindow();
}
