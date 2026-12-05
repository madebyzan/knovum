// @vitest-environment node
import { describe, expect, it } from "vitest";

import { DYNAMIC_LOCALE_KEYS, DYNAMIC_LOCALE_KEY_PREFIXES } from "../../../locales/dynamic-keys";
import { readAllLocaleMessages, readLocaleFragments } from "./support/read-locales";

type LocaleTree = { readonly [key: string]: LocaleTree | string };

function flattenMessages(tree: LocaleTree, parent = "", keys = new Set<string>()) {
  for (const [name, value] of Object.entries(tree)) {
    const key = parent ? `${parent}.${name}` : name;
    if (typeof value === "string") keys.add(key);
    else flattenMessages(value, key, keys);
  }
  return keys;
}

const localeMessages = readAllLocaleMessages(readLocaleFragments());
const englishKeys = flattenMessages(localeMessages.en as LocaleTree);

describe("dynamic locale exceptions", () => {
  it("keeps prefixes unique, non-overlapping and current", () => {
    const prefixes = [...DYNAMIC_LOCALE_KEY_PREFIXES];
    const duplicatePrefixes = prefixes.filter((prefix, index) => prefixes.indexOf(prefix) !== index);
    const overlappingPrefixes: string[][] = [];
    for (const [index, prefix] of prefixes.entries()) {
      for (const other of prefixes.slice(index + 1)) {
        if (prefix.startsWith(other) || other.startsWith(prefix)) {
          overlappingPrefixes.push([prefix, other]);
        }
      }
    }
    const invalidPrefixes = prefixes.filter(
      (prefix) =>
        !prefix.endsWith(".") ||
        prefix.split(".").filter(Boolean).length < 2 ||
        ![...englishKeys].some((key) => key.startsWith(prefix)),
    );

    expect(duplicatePrefixes).toEqual([]);
    expect(overlappingPrefixes).toEqual([]);
    expect(invalidPrefixes).toEqual([]);
  });

  it("keeps exact dynamic keys unique, real and outside prefix exemptions", () => {
    const duplicateKeys = DYNAMIC_LOCALE_KEYS.filter(
      (key, index) => DYNAMIC_LOCALE_KEYS.indexOf(key) !== index,
    );
    const staleKeys = DYNAMIC_LOCALE_KEYS.filter((key) => !englishKeys.has(key));
    const prefixCoveredKeys = DYNAMIC_LOCALE_KEYS.filter((key) =>
      DYNAMIC_LOCALE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix)),
    );

    expect(duplicateKeys).toEqual([]);
    expect(staleKeys).toEqual([]);
    expect(prefixCoveredKeys).toEqual([]);
  });
});
