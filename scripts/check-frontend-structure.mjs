import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");
const srcDir = path.join(repoRoot, "src");

const BANNED_DIRS = new Set([
  "application",
  "domain",
  "infrastructure",
  "services",
  "utils",
  "helpers",
  "composables",
  "common",
  "misc",
  "platform",
  "types",
  "schemas",
]);

const ALLOWED_CORE_DIRS = new Set(["src/features/spaces/canvas/core", "src/shared/contracts/generated/core"]);

const BANNED_VUE_SUFFIX = /(?:Card|Box|Widget|Manager|Details|Detail|List|Row|Entry|Record)\.vue$/u;
const KEBAB_TS = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.(?:test|d))?\.ts$/u;
const PASCAL_VUE = /^[A-Z][A-Za-z0-9]*\.vue$/u;
const TEST_TS = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|[A-Z][A-Za-z0-9]*\.test)(?:\.test)?\.ts$/u;
const BANNED_TS_NAME = /(?:^|\/)(?:core-|base-|common-|native-)|-(?:database|service|native)\.ts$|detail/iu;

const LOCAL_STORAGE_ALLOWLIST = new Set([
  "src/app/workspace-session.ts",
  "src/features/spaces/session/workbench-session.ts",
  "src/features/spaces/document-editing/presentation/use-space-tiptap-surface.ts",
  "src/features/spaces/speech/video-dubbing/presentation/VideoTranslationControls.vue",
]);

const HTML_DND_PATTERN =
  /\bdraggable=["']true["']|:draggable=["']true["']|@drop(?:=|\.)|@dragover\b|\.dataTransfer\b/u;
const CANVAS_FLOAT_PATTERN = /\b(?:material-overlay|shadow-popover|shadow-dialog)\b/u;

const violations = [];

function toPosix(absPath) {
  return path.relative(repoRoot, absPath).split(path.sep).join("/");
}

function checkDirectory(name, rel, full) {
  if (name === "generated" || name === "locales") return;
  if (name === "__tests__") {
    walkTests(full);
    return;
  }
  if (BANNED_DIRS.has(name)) violations.push(`${rel}: forbidden catch-all directory "${name}"`);
  if (name === "components" && rel.startsWith("src/features/")) {
    violations.push(`${rel}: forbidden generic "components/" directory inside a feature`);
  }
  if (name === "core" && !ALLOWED_CORE_DIRS.has(rel)) {
    violations.push(`${rel}: unauthorized "core/" directory`);
  }
  walk(full);
}

function checkTsName(name, rel, dirNames) {
  if (name === "index.ts") violations.push(`${rel}: barrel index.ts files are forbidden`);
  const stem = name.slice(0, -3);
  if (dirNames.has(stem)) violations.push(`${rel}: sibling file and directory sharing stem "${stem}"`);
  if (!KEBAB_TS.test(name)) violations.push(`${rel}: TypeScript filename must be kebab-case`);
  if (BANNED_TS_NAME.test(name)) violations.push(`${rel}: forbidden generic/detail filename pattern`);
  if (name.endsWith("-types.ts") && name !== "object-types.ts") {
    violations.push(`${rel}: forbidden "*-types.ts" filename`);
  }
  if (rel.includes("/schema/") && name.endsWith("-schema.ts")) {
    violations.push(`${rel}: redundant "-schema.ts" suffix inside schema/ directory`);
  }
}

function checkVueName(name, rel) {
  if (!PASCAL_VUE.test(name)) violations.push(`${rel}: Vue SFC filename must be PascalCase`);
  if (BANNED_VUE_SUFFIX.test(name)) violations.push(`${rel}: forbidden generic Vue component suffix`);
}

function checkVueContent(rel, source) {
  for (const [, attrs] of source.matchAll(/<script\b([^>]*)>/gu)) {
    if (!/\bsetup\b/u.test(attrs) || !/\blang=["']ts["']/u.test(attrs)) {
      violations.push(`${rel}: Vue SFC must use <script setup lang="ts">`);
    }
  }
  for (const [, css] of source.matchAll(/<style\b[^>]*\bscoped\b[^>]*>([\s\S]*?)<\/style>/gu)) {
    if (/@apply\b/u.test(css)) violations.push(`${rel}: @apply inside <style scoped> is forbidden`);
  }
  if (
    rel.startsWith("src/features/spaces/canvas/workbench/presentation/nodes/") &&
    !rel.endsWith("Bar.vue") &&
    CANVAS_FLOAT_PATTERN.test(source)
  ) {
    violations.push(`${rel}: canvas node surfaces must not use floating popover/dialog elevation`);
  }
}

function checkSourceContent(rel, full) {
  const source = fs.readFileSync(full, "utf8");
  if (rel.endsWith(".vue")) checkVueContent(rel, source);
  if (source.includes("JSON.parse(JSON.stringify(")) {
    violations.push(`${rel}: use structuredClone instead of JSON.parse(JSON.stringify(...))`);
  }
  if (source.includes("invokeCommand<unknown>")) {
    violations.push(`${rel}: invokeCommand<unknown> is forbidden; specify a concrete response type`);
  }
  if (source.includes("plugin:secrets|") && rel !== "src/foundation/secrets/secret-store.ts") {
    violations.push(`${rel}: plugin:secrets|* calls are confined to src/foundation/secrets/secret-store.ts`);
  }
  if (HTML_DND_PATTERN.test(source)) {
    violations.push(
      `${rel}: HTML5 Drag-and-Drop is forbidden under Tauri dragDropEnabled; use usePointerDrag`,
    );
  }
  if (/\blocalStorage\b/u.test(source) && !LOCAL_STORAGE_ALLOWLIST.has(rel)) {
    violations.push(`${rel}: localStorage is confined to approved session persistence files`);
  }
}

function walkTests(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTests(full);
    else if (entry.name.endsWith(".ts") && !TEST_TS.test(entry.name)) {
      violations.push(`${toPosix(full)}: test filename must be kebab-case.ts or ComponentName.test.ts`);
    }
  }
}

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const dirNames = new Set(entries.filter((e) => e.isDirectory()).map((e) => e.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = toPosix(full);
    if (entry.isDirectory()) {
      checkDirectory(entry.name, rel, full);
      continue;
    }
    if (entry.name.endsWith(".ts")) checkTsName(entry.name, rel, dirNames);
    else if (entry.name.endsWith(".vue")) checkVueName(entry.name, rel);
    else continue;
    checkSourceContent(rel, full);
  }
}

walk(srcDir);

if (violations.length > 0) {
  console.error(`Frontend structure check failed with ${violations.length} violation(s):`);
  for (const violation of violations) console.error(`  - ${violation}`);
  process.exit(1);
}

console.log("Frontend structure check passed.");
