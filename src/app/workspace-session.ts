import type { Router } from "vue-router";
import { z } from "zod";

import { readStorageItem, removeStorageItem, writeStorageItem } from "../foundation/storage/local-storage";

const LAST_ROUTE_KEY = "knovum.workspace.lastRoute";
const LAST_NON_SETTINGS_ROUTE_KEY = "knovum.workspace.lastNonSettingsRoute";
const routeSchema = z
  .string()
  .startsWith("/")
  .refine((path) => !path.startsWith("//"));

function readRoute(key: string): string | undefined {
  const value = readStorageItem(key);
  if (value === null) return undefined;

  const parsed = routeSchema.safeParse(value);
  if (parsed.success) return parsed.data;

  removeStorageItem(key);
  return undefined;
}

export async function returnToWorkspace(router: Router): Promise<void> {
  const path = readRoute(LAST_NON_SETTINGS_ROUTE_KEY);
  await router.push(path && router.resolve(path).name === "spaces" ? path : "/spaces");
}

export async function restoreWorkspaceSession(
  router: Router,
  options?: { restorePrevious?: boolean },
): Promise<void> {
  if (options?.restorePrevious === false) {
    removeStorageItem(LAST_ROUTE_KEY);
    return;
  }
  const path = readRoute(LAST_ROUTE_KEY);
  if (!path || router.resolve(path).matched.length === 0) return;
  await router.replace(path);
}

export function installWorkspaceSessionPersistence(router: Router): void {
  router.afterEach((to) => {
    writeStorageItem(LAST_ROUTE_KEY, to.fullPath);
    if (to.name === "spaces") {
      writeStorageItem(LAST_NON_SETTINGS_ROUTE_KEY, to.fullPath);
    }
  });
}
