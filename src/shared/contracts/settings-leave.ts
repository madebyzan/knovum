import type { InjectionKey } from "vue";

export interface SettingsLeaveParticipant {
  prepare(): Promise<boolean>;
  finalize?(): void;
}

export interface SettingsLeaveCoordinator {
  register(participant: SettingsLeaveParticipant): () => void;
  requestLeave(): Promise<void>;
}

export const settingsLeaveCoordinatorKey: InjectionKey<SettingsLeaveCoordinator> = Symbol(
  "settings-leave-coordinator",
);

export interface SettingsLeaveFlow {
  prepare(): Promise<boolean>;
  finalize(): void;
}

/**
 * The one sequential-prepare algorithm shared by leave owners: snapshot the participants when a
 * leave begins, await every `prepare()` in registration order so prompts resolve one at a time,
 * and clear the snapshot on the first rejection so `finalize()` only ever runs over a fully
 * prepared set.
 */
export function createSettingsLeaveFlow(participants: Set<SettingsLeaveParticipant>): SettingsLeaveFlow {
  let prepared: SettingsLeaveParticipant[] = [];
  async function prepare() {
    prepared = [...participants];
    for (const participant of prepared) {
      // oxlint-disable-next-line no-await-in-loop -- nested leave prompts must resolve one at a time.
      if (!(await participant.prepare())) {
        prepared = [];
        return false;
      }
    }
    return true;
  }
  function finalize() {
    for (const participant of prepared) participant.finalize?.();
    prepared = [];
  }
  return { prepare, finalize };
}
