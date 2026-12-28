// @vitest-environment node
import { camelCase, isPlainObject } from "es-toolkit";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { readAllLocaleMessages, readLocaleFragments } from "./support/read-locales";

const localeFragments = readLocaleFragments();

interface ModulePath {
  locale: string;
  segments: string[];
}

interface ValueIssues {
  blankMessages: string[];
  emptyGroups: string[];
  nonStringLeaves: string[];
}

function parseModulePath(path: string): ModulePath {
  const match = path.match(/\/locales\/([^/]+)\/(.+)\.json$/u);
  if (!match) throw new Error(`Unexpected locale module path: ${path}`);
  return { locale: match[1]!, segments: match[2]!.split("/") };
}

function displayModulePath(path: string) {
  const { locale, segments } = parseModulePath(path);
  return `${locale}/${segments.join("/")}.json`;
}

function namespaceCollisions() {
  const claims = new Map<string, Set<string>>();

  for (const path of Object.keys(localeFragments)) {
    const { locale, segments } = parseModulePath(path);
    for (const [index] of segments.entries()) {
      const namespace = segments
        .slice(0, index + 1)
        .map((segment) => camelCase(segment))
        .join(".");
      const kind = index === segments.length - 1 ? "file" : "directory";
      const diskPath = segments.slice(0, index + 1).join("/");
      const key = `${locale}:${namespace}`;
      const namespaceClaims = claims.get(key) ?? new Set<string>();
      namespaceClaims.add(`${diskPath} (${kind})`);
      claims.set(key, namespaceClaims);
    }
  }

  return [...claims].flatMap(([namespace, namespaceClaims]) =>
    namespaceClaims.size > 1 ? [`${namespace}: ${[...namespaceClaims].join(", ")}`] : [],
  );
}

function inspectValue(value: unknown, path: string, issues: ValueIssues) {
  if (typeof value === "string") {
    if (value.trim() === "") issues.blankMessages.push(path);
    return;
  }
  if (!isPlainObject(value)) {
    issues.nonStringLeaves.push(path);
    return;
  }

  const entries = Object.entries(value);
  if (entries.length === 0) issues.emptyGroups.push(path);
  for (const [key, child] of entries) inspectValue(child, `${path}.${key}`, issues);
}

function collectValueIssues(): ValueIssues {
  const issues: ValueIssues = { blankMessages: [], emptyGroups: [], nonStringLeaves: [] };
  for (const [path, fragment] of Object.entries(localeFragments)) {
    inspectValue(fragment, displayModulePath(path), issues);
  }
  return issues;
}

describe("locale structure", () => {
  it("uses canonical BCP 47 language roots", () => {
    const roots = [...new Set(Object.keys(localeFragments).map((path) => parseModulePath(path).locale))];
    expect(roots.filter((locale) => Intl.getCanonicalLocales(locale)[0] !== locale)).toEqual([]);
  });

  it("uses kebab-case segments in every locale module path", () => {
    const invalidPaths = Object.keys(localeFragments)
      .filter((path) =>
        parseModulePath(path).segments.some((segment) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(segment)),
      )
      .map(displayModulePath);
    expect(invalidPaths).toEqual([]);
  });

  it("keeps normalized locale namespaces collision-free", () => {
    expect(namespaceCollisions()).toEqual([]);
  });

  it("contains no empty message groups", () => {
    expect(collectValueIssues().emptyGroups).toEqual([]);
  });

  it("contains no blank messages", () => {
    expect(collectValueIssues().blankMessages).toEqual([]);
  });

  it("contains only string message leaves", () => {
    expect(collectValueIssues().nonStringLeaves).toEqual([]);
  });

  it("compiles every message across all locales without vue-i18n syntax errors", () => {
    type Tree = { readonly [key: string]: Tree | string };
    const flatten = (tree: Tree, prefix = "", out: string[] = []) => {
      for (const [k, v] of Object.entries(tree)) {
        const key = prefix ? `${prefix}.${k}` : k;
        if (typeof v === "string") out.push(key);
        else flatten(v, key, out);
      }
      return out;
    };
    const allMessages = readAllLocaleMessages(localeFragments);
    const compileFailures: string[] = [];

    for (const [locale, tree] of Object.entries(allMessages)) {
      const i18n = createI18n({
        legacy: false,
        locale,
        fallbackLocale: false,
        missingWarn: false,
        fallbackWarn: false,
        messages: { [locale]: tree },
      });
      for (const key of flatten(tree as Tree)) {
        try {
          i18n.global.t(key);
        } catch (cause) {
          compileFailures.push(`${locale}:${key}: ${cause instanceof Error ? cause.message : String(cause)}`);
        }
      }
    }

    expect(compileFailures).toEqual([]);
  });
});
