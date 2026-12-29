export const LAST_CLIP_SPACE_KEY = "knovum_clip_last_space_id";

export async function readLastClipSpaceId(): Promise<string | undefined> {
  const stored = await chrome.storage.local.get(LAST_CLIP_SPACE_KEY);
  const raw = stored[LAST_CLIP_SPACE_KEY];
  return typeof raw === "string" && raw.trim() ? raw.trim() : undefined;
}

export async function saveLastClipSpaceId(spaceId: string): Promise<void> {
  const trimmed = spaceId.trim();
  if (!trimmed) return;
  await chrome.storage.local.set({ [LAST_CLIP_SPACE_KEY]: trimmed });
}
