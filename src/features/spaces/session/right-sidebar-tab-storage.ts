import { z } from "zod";

import { readStorageItem, writeStorageItem } from "../../../foundation/storage/local-storage";
import type { RightSidebarTab } from "./right-sidebar-tab";

export interface SpaceRightSidebarSnapshot {
  readonly tabs: readonly RightSidebarTab[];
  readonly activeTabId: string | undefined;
}

const STORAGE_KEY = "knovum:right-sidebar:space-tabs";
const MAX_STORED_SPACES = 24;

const persistedRightSidebarTabSchema: z.ZodType<RightSidebarTab> = z.discriminatedUnion("kind", [
  z.object({ id: z.string(), kind: z.literal("chat"), conversationId: z.string() }),
  z.object({ id: z.string(), kind: z.literal("browser"), browserTabId: z.string() }),
  z.object({ id: z.string(), kind: z.literal("new-tab") }),
]);

const persistedSpaceSnapshotSchema = z
  .object({
    tabs: z
      .array(z.unknown())
      .catch([])
      .transform((items) =>
        items.flatMap((item) => {
          const parsed = persistedRightSidebarTabSchema.safeParse(item);
          return parsed.success ? [parsed.data] : [];
        }),
      ),
    activeTabId: z.string().optional().catch(undefined),
  })
  .transform(({ tabs, activeTabId }): SpaceRightSidebarSnapshot => ({
    tabs,
    activeTabId: tabs.some((tab) => tab.id === activeTabId) ? activeTabId : tabs[0]?.id,
  }));

const persistedSnapshotsRecordSchema = z.record(z.string(), z.unknown());

export function readRightSidebarSnapshots(): Map<string, SpaceRightSidebarSnapshot> {
  const map = new Map<string, SpaceRightSidebarSnapshot>();
  const raw = readStorageItem(STORAGE_KEY);
  if (!raw) return map;
  try {
    const record = persistedSnapshotsRecordSchema.safeParse(JSON.parse(raw));
    if (!record.success) return map;
    for (const [spaceId, value] of Object.entries(record.data)) {
      const snapshot = persistedSpaceSnapshotSchema.safeParse(value);
      if (snapshot.success) map.set(spaceId, snapshot.data);
    }
  } catch {
    return map;
  }
  return map;
}

export function writeRightSidebarSnapshots(snapshots: Map<string, SpaceRightSidebarSnapshot>): void {
  const entries = [...snapshots.entries()].slice(-MAX_STORED_SPACES);
  writeStorageItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
}
