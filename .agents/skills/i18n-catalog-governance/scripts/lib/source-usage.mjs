import fs from "node:fs";
import path from "node:path";

import { stripSourceComments } from "../js-lexer.mjs";

const SKIPPED_DIRS = new Set(["__tests__", "tests", "node_modules", "dist", "generated"]);
const SOURCE_FILE = /\.(?:ts|tsx|js|vue)$/u;
const TEST_FILE = /\.(?:test|spec)\./u;
const CALL_PATTERN = /(?:\$t|\bt)\(\s*["'`]([^"'`$]+)["'`]/gu;

function escapeForRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function buildNamespaceRegex(namespaces) {
  if (namespaces.length === 0) return null;
  const alternation = namespaces.map(escapeForRegex).join("|");
  return new RegExp(`["'\`]((?:${alternation})(?:\\.[A-Za-z0-9_-]+)*\\.?)["'\`]`, "gu");
}

function scanSourceFile(full, collectors, patterns) {
  const source = stripSourceComments(fs.readFileSync(full, "utf8"), full.endsWith(".vue"));
  for (const match of source.matchAll(patterns.call)) collectors.staticCalls.add(match[1]);
  if (patterns.namespaces) {
    for (const match of source.matchAll(patterns.namespaces)) collectors.referencedLiterals.add(match[1]);
  }
}

export function collectSourceUsage(root, srcDirRel, localesDirRel, namespaces) {
  const srcDir = path.resolve(root, srcDirRel);
  const collectors = { staticCalls: new Set(), referencedLiterals: new Set() };
  if (!fs.existsSync(srcDir)) return collectors;
  const patterns = { call: CALL_PATTERN, namespaces: buildNamespaceRegex(namespaces) };
  const localesAbs = path.resolve(root, localesDirRel);

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (full === localesAbs) continue;
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) walk(full);
      } else if (SOURCE_FILE.test(entry.name) && !TEST_FILE.test(entry.name)) {
        scanSourceFile(full, collectors, patterns);
      }
    }
  }
  walk(srcDir);
  return collectors;
}
