import { onUnmounted, provide } from "vue";
import { onBeforeRouteLeave, onBeforeRouteUpdate } from "vue-router";

import { registerWindowCloseCommit } from "../../../foundation/lifecycle/window-close-coordinator";
import {
  ApplicationLeaveCancelled,
  isApplicationLeaveCancelled,
} from "../../../shared/contracts/application-leave";
import {
  createSettingsLeaveFlow,
  settingsLeaveCoordinatorKey,
  type SettingsLeaveParticipant,
} from "../../../shared/contracts/settings-leave";

export function useSettingsLeaveCoordinator() {
  const participants = new Set<SettingsLeaveParticipant>();
  const leave = createSettingsLeaveFlow(participants);
  let pending: Promise<void> | undefined;
  async function decideLeave() {
    if (!(await leave.prepare())) throw new ApplicationLeaveCancelled();
    leave.finalize();
  }
  function requestLeave() {
    pending ??= decideLeave().finally(() => (pending = undefined));
    return pending;
  }
  provide(settingsLeaveCoordinatorKey, {
    register(participant) {
      participants.add(participant);
      return () => participants.delete(participant);
    },
    requestLeave,
  });
  async function allowRouteLeave() {
    try {
      await requestLeave();
      return true;
    } catch (error) {
      if (isApplicationLeaveCancelled(error)) return false;
      throw error;
    }
  }

  const unregisterWindowCloseCommit = registerWindowCloseCommit(requestLeave);
  onUnmounted(unregisterWindowCloseCommit);
  onBeforeRouteLeave(allowRouteLeave);
  onBeforeRouteUpdate((to, from) => (to.query.pane === from.query.pane ? true : allowRouteLeave()));
}
