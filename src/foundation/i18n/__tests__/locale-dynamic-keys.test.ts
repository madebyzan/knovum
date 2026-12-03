// @vitest-environment node
import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { DYNAMIC_LOCALE_KEY_ENTRIES } from "../locales/dynamic-exact-keys";
import { DYNAMIC_LOCALE_KEY_GROUPS, DYNAMIC_LOCALE_KEYS } from "../locales/dynamic-keys";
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

describe("dynamic locale key ownership", () => {
  it("documents prefix ownership and keeps prefixes narrow", () => {
    const prefixes = DYNAMIC_LOCALE_KEY_GROUPS.map(({ prefix }) => prefix);
    const duplicatePrefixes = prefixes.filter((prefix, index) => prefixes.indexOf(prefix) !== index);
    const overlappingPrefixes: string[][] = [];
    for (const [index, prefix] of prefixes.entries()) {
      for (const other of prefixes.slice(index + 1)) {
        if (prefix.startsWith(other) || other.startsWith(prefix)) {
          overlappingPrefixes.push([prefix, other]);
        }
      }
    }
    const incompleteGroups = DYNAMIC_LOCALE_KEY_GROUPS.filter(
      ({ owner, reason }) => owner.trim() === "" || reason.trim() === "",
    );
    const invalidOwners = DYNAMIC_LOCALE_KEY_GROUPS.filter(({ owner }) => !existsSync(join("src", owner)));
    const staleGroups = DYNAMIC_LOCALE_KEY_GROUPS.filter(
      ({ prefix }) => ![...englishKeys].some((key) => key.startsWith(prefix)),
    );

    expect(duplicatePrefixes).toEqual([]);
    expect(overlappingPrefixes).toEqual([]);
    expect(incompleteGroups).toEqual([]);
    expect(invalidOwners).toEqual([]);
    expect(staleGroups).toEqual([]);
    expect(prefixes.every((prefix) => prefix.endsWith("."))).toBe(true);
  });

  it("keeps exact dynamic keys owned, unique, real and outside prefix exemptions", () => {
    const duplicateKeys = DYNAMIC_LOCALE_KEYS.filter(
      (key, index) => DYNAMIC_LOCALE_KEYS.indexOf(key) !== index,
    );
    const staleKeys = DYNAMIC_LOCALE_KEYS.filter((key) => !englishKeys.has(key));
    const prefixCoveredKeys = DYNAMIC_LOCALE_KEYS.filter((key) =>
      DYNAMIC_LOCALE_KEY_GROUPS.some(({ prefix }) => key.startsWith(prefix)),
    );
    const unownedKeys = DYNAMIC_LOCALE_KEY_ENTRIES.flatMap(({ keys, owner, reason }) =>
      owner.trim() === "" || reason.trim() === "" ? keys : [],
    );
    const invalidOwners = DYNAMIC_LOCALE_KEY_ENTRIES.filter(({ owner }) => !existsSync(join("src", owner)));
    const groupedKeys = new Set(DYNAMIC_LOCALE_KEY_ENTRIES.flatMap(({ keys }) => keys));
    const ungroupedKeys = DYNAMIC_LOCALE_KEYS.filter((key) => !groupedKeys.has(key));

    expect(duplicateKeys).toEqual([]);
    expect(staleKeys).toEqual([]);
    expect(prefixCoveredKeys).toEqual([]);
    expect(unownedKeys).toEqual([]);
    expect(invalidOwners).toEqual([]);
    expect(ungroupedKeys).toEqual([]);
  });
});
