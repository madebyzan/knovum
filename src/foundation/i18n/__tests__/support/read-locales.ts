import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  assembleLocaleMessages,
  SUPPORTED_LOCALES,
  type Locale,
  type Messages,
} from "../../locales/locale-loader";

const LOCALES_ROOT = "src/foundation/i18n/locales";

export function readLocaleFragments(): Record<string, unknown> {
  const fragments: Record<string, unknown> = {};
  for (const entry of readdirSync(LOCALES_ROOT, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const diskPath = join(entry.parentPath, entry.name);
    const virtualPath = `/${diskPath.replaceAll("\\", "/")}`;
    fragments[virtualPath] = JSON.parse(readFileSync(diskPath, "utf8")) as unknown;
  }
  return fragments;
}

export function readAllLocaleMessages(fragments: Record<string, unknown>): Record<Locale, Messages> {
  const entries = Object.entries(fragments).map(
    ([path, value]) =>
      [path.replace(/^\/src\/foundation\/i18n\/locales\//u, "./"), value as Messages] as const,
  );
  return Object.fromEntries(
    SUPPORTED_LOCALES.map((locale) => [locale, assembleLocaleMessages(locale, entries)]),
  ) as Record<Locale, Messages>;
}
