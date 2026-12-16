export interface SpaceSessionParticipant {
  commit(): Promise<void>;
  finalize?(): void;
  /**
   * Optional synchronous guard indicating whether this participant currently holds dirty or active
   * session work that requires blocking a destructive leave (library/close). Participants omitting
   * this always block destructive leaves.
   */
  needsCommit?(): boolean;
  /**
   * True when `commit()` may present an interactive confirmation dialog (e.g., unsaved image edit).
   * Non-blocking tab switches skip interactive dialogs so clicking a tab never stalls on a prompt.
   */
  interactiveLeave?: boolean;
  phase?: "content" | "layout" | "persistence";
  resume?(): void;
  suspend?(): void;
  /** The editor tab whose work this participant stores. */
  editorOwner?: { spaceId: string; tabId: string };
}

interface SessionCommitScope {
  spaceIds?: readonly string[];
  tabIds?: readonly string[];
}

const participants = new Set<SpaceSessionParticipant>();

export function registerSpaceSessionParticipant(participant: SpaceSessionParticipant) {
  participants.add(participant);
  return () => {
    participants.delete(participant);
  };
}

export function snapshotSpaceSessionParticipants(): readonly SpaceSessionParticipant[] {
  return [...participants];
}

export async function flushSpaceSessionContent(scope?: SessionCommitScope) {
  const selected = participantsInPhase(snapshotSpaceSessionParticipants(), "content").filter(
    (participant) => !scope || includesParticipant(participant, scope),
  );
  await prepareParticipants(selected);
  finalizeParticipants(selected);
}

export async function prepareEditorSessionClose(scope: SessionCommitScope) {
  const selected = snapshotSpaceSessionParticipants().filter(
    (participant) => participant.editorOwner && includesParticipant(participant, scope),
  );
  await prepareParticipants(selected);
  return () => finalizeParticipants(selected);
}

export function hasBlockingSessionParticipants(scope?: SessionCommitScope): boolean {
  return participantsInPhase(snapshotSpaceSessionParticipants(), "content").some(
    (participant) =>
      (!scope || includesParticipant(participant, scope)) &&
      (participant.needsCommit ? participant.needsCommit() : true),
  );
}

/**
 * Initiates all non-interactive outgoing participants synchronously while the outgoing Space is
 * still active (capturing camera, reader, drafts, inline text, and autosave state), then settles
 * their async persistence in the background without blocking Frame-0 tab activation.
 */
export function flushSpaceSessionBackground(scope?: SessionCommitScope): Promise<void> {
  const selected = snapshotSpaceSessionParticipants().filter(
    (participant) =>
      !participant.interactiveLeave && (!scope || includesParticipant(participant, scope)),
  );
  const settled = selected.map((participant) => {
    let commitPromise: Promise<void>;
    try {
      commitPromise = Promise.resolve(participant.commit());
    } catch (error) {
      commitPromise = Promise.reject(error);
    }
    return commitPromise.then(() => {
      participant.finalize?.();
      return undefined;
    });
  });
  return Promise.all(settled).then(() => undefined);
}

export async function flushSpaceSessionCommits(
  afterContent?: () => Promise<void>,
  scope?: SessionCommitScope,
) {
  const selected = snapshotSpaceSessionParticipants().filter(
    (participant) => !scope || includesParticipant(participant, scope),
  );
  await prepareParticipants(participantsInPhase(selected, "content"));
  await afterContent?.();
  await prepareParticipants(participantsInPhase(selected, "layout"));
  await prepareParticipants(participantsInPhase(selected, "persistence"));
  finalizeParticipants(selected);
}

function includesParticipant(participant: SpaceSessionParticipant, scope: SessionCommitScope) {
  const owner = participant.editorOwner;
  if (!owner) return !scope.tabIds;
  if (scope.spaceIds && !scope.spaceIds.includes(owner.spaceId)) return false;
  return !scope.tabIds || scope.tabIds.includes(owner.tabId);
}

async function prepareParticipants(selected: readonly SpaceSessionParticipant[]) {
  for (const participant of selected) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Save decisions must be presented in a stable order.
    await participant.commit();
  }
}

function finalizeParticipants(selected: readonly SpaceSessionParticipant[]) {
  for (const participant of selected) participant.finalize?.();
}

function participantsInPhase(
  selected: readonly SpaceSessionParticipant[],
  phase: NonNullable<SpaceSessionParticipant["phase"]>,
) {
  return selected.filter(({ phase: owner }) => owner === phase || (phase === "content" && !owner));
}
